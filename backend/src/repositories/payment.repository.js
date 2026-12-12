const pool = require("../config/db.js");
const { extendPaidUntil, toDateStr } = require("../utils/dates.js");

// Las tablas se crean por migración (npm run migrate). Esta red de seguridad
// garantiza que un pago nunca falle porque la migración no se corrió todavía.
const {
  MP_PROCESSED_PAYMENTS_SQL,
  MEMBER_PAYMENTS_SQL,
} = require("../../migrations/001_pagos_y_correcciones.js");

let tablesReady = false;
async function ensureTables() {
  if (tablesReady) return;
  await pool.query(MP_PROCESSED_PAYMENTS_SQL);
  await pool.query(MEMBER_PAYMENTS_SQL);
  tablesReady = true;
}

class PaymentRepository {
  /**
   * Acredita meses de cuota de forma atómica e idempotente.
   * - La fila en mp_processed_payments (PK = id de pago) actúa como "candado":
   *   si dos procesos (webhook y retorno del checkout) llegan a la vez, solo
   *   uno logra insertarla; el otro recibe ER_DUP_ENTRY y no acredita.
   * - El socio se bloquea con SELECT ... FOR UPDATE para calcular el nuevo
   *   vencimiento sin carreras.
   */
  async creditMemberMonths({
    memberId,
    months,
    amount,
    expectedAmount = null,
    source,
    externalId = null,
    paymentMethod = null,
    notes = null,
    createdBy = null,
  }) {
    await ensureTables();
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();

      if (source === "mercadopago") {
        try {
          await conn.query(
            `INSERT INTO mp_processed_payments (payment_id, member_id, months, amount)
             VALUES (?, ?, ?, ?)`,
            [
              String(externalId),
              Number(memberId),
              Number(months),
              Number(amount) || 0,
            ],
          );
        } catch (error) {
          if (error.code === "ER_DUP_ENTRY") {
            await conn.rollback();
            return { credited: false, alreadyProcessed: true };
          }
          throw error;
        }
      }

      const [members] = await conn.query(
        `SELECT idmembers, paid_until FROM members WHERE idmembers = ? FOR UPDATE`,
        [memberId],
      );
      if (!members.length) {
        await conn.rollback();
        const error = new Error("Socio no encontrado");
        error.statusCode = 404;
        throw error;
      }

      const before = toDateStr(members[0].paid_until);
      const after = extendPaidUntil(before, months);

      await conn.query(
        `UPDATE members SET status = 'active', paid_until = ? WHERE idmembers = ?`,
        [after, memberId],
      );

      await conn.query(
        `INSERT INTO member_payments
          (member_id, source, external_id, months, amount, expected_amount,
           payment_method, paid_until_before, paid_until_after, notes, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          memberId,
          source,
          externalId ? String(externalId) : null,
          months,
          Number(amount) || 0,
          expectedAmount,
          paymentMethod,
          before,
          after,
          notes ? String(notes).slice(0, 255) : null,
          createdBy,
        ],
      );

      await conn.commit();
      return { credited: true, paidUntilBefore: before, paidUntil: after };
    } catch (error) {
      try {
        await conn.rollback();
      } catch {
        /* conexión ya cerrada */
      }
      throw error;
    } finally {
      conn.release();
    }
  }

  async isMercadoPagoPaymentProcessed(paymentId) {
    await ensureTables();
    const [rows] = await pool.query(
      `SELECT 1 FROM mp_processed_payments WHERE payment_id = ? LIMIT 1`,
      [String(paymentId)],
    );
    return rows.length > 0;
  }

  async findByMember(memberId, limit = 50) {
    await ensureTables();
    const [rows] = await pool.query(
      `SELECT p.*, u.name AS created_by_name
       FROM member_payments p
       LEFT JOIN users u ON u.idusers = p.created_by
       WHERE p.member_id = ?
       ORDER BY p.created_at DESC, p.id DESC
       LIMIT ?`,
      [memberId, Number(limit)],
    );
    return rows;
  }

  async findRecent({ from, to, source, limit = 200 }) {
    await ensureTables();
    let query = `
      SELECT p.*, m.first_name, m.last_name, m.dni, m.member_number,
             u.name AS created_by_name
      FROM member_payments p
      JOIN members m ON m.idmembers = p.member_id
      LEFT JOIN users u ON u.idusers = p.created_by
      WHERE 1=1`;
    const params = [];
    if (from) {
      query += " AND p.created_at >= ?";
      params.push(`${from} 00:00:00`);
    }
    if (to) {
      query += " AND p.created_at <= ?";
      params.push(`${to} 23:59:59`);
    }
    if (source) {
      query += " AND p.source = ?";
      params.push(source);
    }
    query += " ORDER BY p.created_at DESC, p.id DESC LIMIT ?";
    params.push(Math.min(Number(limit) || 200, 1000));
    const [rows] = await pool.query(query, params);
    return rows;
  }
}

module.exports = new PaymentRepository();
