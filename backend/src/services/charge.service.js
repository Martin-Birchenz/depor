// Cobros genéricos (abonos de pileta, colonia, y más adelante señas o
// cursos). Un cobro se paga por Mercado Pago o en caja; al pagarse se avisa
// al módulo dueño (onPaid) para que active el abono o confirme la vacante.
const pool = require("../config/db.js");
const { preferenceClient } = require("../config/mercadopago.js");

const REF_PREFIX = "charge";
const PENDING_MINUTES = 60 * 24; // un cobro online pendiente vence a las 24 h

// Cada módulo registra qué hacer cuando su cobro se paga:
// handlers[kind] = async (conn, charge) => void   (dentro de la transacción)
const paidHandlers = {};

function registerPaidHandler(kind, handler) {
  paidHandlers[kind] = handler;
}

function buildExternalReference(chargeId) {
  return `${REF_PREFIX}:${chargeId}`;
}

function parseExternalReference(ref) {
  if (typeof ref !== "string") return null;
  const [prefix, id] = ref.split(":");
  if (prefix !== REF_PREFIX) return null;
  const chargeId = Number(id);
  return Number.isInteger(chargeId) && chargeId > 0 ? { chargeId } : null;
}

// Fechas de cobros siempre en UTC ("YYYY-MM-DD HH:MM:SS"), sin depender de la
// zona horaria del servidor ni de la sesión de MySQL.
function utcString(ms) {
  return new Date(ms).toISOString().slice(0, 19).replace("T", " ");
}

function httpError(status, message) {
  const error = new Error(message);
  error.statusCode = status;
  return error;
}

async function createCharge(conn, data) {
  const db = conn || pool;
  const [result] = await db.query(
    `INSERT INTO charges
      (kind, reference_id, description, amount, status, payment_source,
       payer_name, payer_dni, payer_phone, payer_email, notes, created_by,
       expires_at, paid_at, amount_paid)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      data.kind,
      data.referenceId ?? null,
      String(data.description).slice(0, 200),
      Number(data.amount),
      data.status || "pendiente",
      data.paymentSource || null,
      data.payerName || null,
      data.payerDni || null,
      data.payerPhone || null,
      data.payerEmail || null,
      data.notes ? String(data.notes).slice(0, 255) : null,
      data.createdBy ?? null,
      data.status === "pagado"
        ? null
        : utcString(
            Date.now() + (data.expiresMinutes || PENDING_MINUTES) * 60000,
          ),
      data.status === "pagado" ? utcString(Date.now()) : null,
      data.status === "pagado" ? Number(data.amount) : null,
    ],
  );
  return result.insertId;
}

async function findById(id) {
  const [rows] = await pool.query("SELECT * FROM charges WHERE id = ?", [id]);
  return rows[0] || null;
}

async function findByMercadoPagoId(paymentId) {
  try {
    const [rows] = await pool.query(
      "SELECT * FROM charges WHERE mp_payment_id = ? LIMIT 1",
      [String(paymentId)],
    );
    return rows[0] || null;
  } catch (error) {
    // Migración 002 sin aplicar: no hay tabla de cobros todavía.
    if (error.code === "ER_NO_SUCH_TABLE") return null;
    throw error;
  }
}

// Resumen público de un cobro pagado (p. ej. el código del abono de pileta)
// para mostrar al volver de Mercado Pago.
const summaryHandlers = {};
function registerSummaryHandler(kind, handler) {
  summaryHandlers[kind] = handler;
}
async function publicSummary(chargeId) {
  const charge = await findById(chargeId);
  if (!charge) return null;
  const base = {
    chargeId: charge.id,
    kind: charge.kind,
    description: charge.description,
    amount: Number(charge.amount),
    status: charge.status,
  };
  const extra = summaryHandlers[charge.kind]
    ? await summaryHandlers[charge.kind](charge)
    : {};
  return { ...base, ...extra };
}

function trimUrl(url) {
  return (url || "").trim().replace(/\/$/, "");
}

/**
 * Crea la preferencia de Checkout Pro para un cobro pendiente.
 * `returnPath` es la página pública a la que vuelve la persona (ej. /pileta).
 */
async function createCheckout(
  charge,
  returnPath,
  { expiresMinutes = PENDING_MINUTES } = {},
) {
  if (!process.env.MERCADO_PAGO_ACCESS_TOKEN) {
    throw httpError(503, "El pago online no está disponible en este momento.");
  }
  const frontendUrl =
    trimUrl(process.env.FRONTEND_URL) || "http://localhost:5173";
  const backendUrl = trimUrl(process.env.BACKEND_URL);
  const returnUrl = `${frontendUrl}${returnPath}?mp=retorno`;

  const body = {
    items: [
      {
        id: `charge_${charge.id}`,
        title: `${charge.description} - El Depor`.slice(0, 250),
        category_id: "services",
        quantity: 1,
        unit_price: Number(charge.amount),
        currency_id: "ARS",
      },
    ],
    payer: {
      name: charge.payer_name || undefined,
      ...(charge.payer_email ? { email: charge.payer_email } : {}),
    },
    external_reference: buildExternalReference(charge.id),
    statement_descriptor: (
      process.env.MP_STATEMENT_DESCRIPTOR || "CLUB DEPOR"
    ).slice(0, 22),
    metadata: { charge_id: charge.id, kind: charge.kind },
    back_urls: { success: returnUrl, failure: returnUrl, pending: returnUrl },
    expires: true,
    expiration_date_to: new Date(
      Date.now() + expiresMinutes * 60000,
    ).toISOString(),
  };
  if (frontendUrl.startsWith("https://")) body.auto_return = "approved";
  if (backendUrl.startsWith("https://")) {
    body.notification_url = `${backendUrl}/api/payments/webhook`;
  }

  try {
    const preference = await preferenceClient.create({ body });
    const useSandbox = process.env.MERCADO_PAGO_USE_SANDBOX === "true";
    return useSandbox ? preference.sandbox_init_point : preference.init_point;
  } catch (error) {
    console.error(
      "Error creando preferencia MP (cobro):",
      error?.message || error,
    );
    throw httpError(
      502,
      "No se pudo generar el link de pago. Probá de nuevo en unos minutos.",
    );
  }
}

/**
 * Marca un cobro como pagado de forma atómica e idempotente y ejecuta la
 * acción del módulo (activar abono, confirmar vacante). Si dos avisos del
 * mismo pago llegan juntos, el segundo no hace nada.
 */
async function markPaid(
  chargeId,
  { source, mpPaymentId = null, amountPaid = null, userId = null },
) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query(
      "SELECT * FROM charges WHERE id = ? FOR UPDATE",
      [chargeId],
    );
    const charge = rows[0];
    if (!charge) throw httpError(404, "Cobro no encontrado");

    if (charge.status === "pagado") {
      await conn.rollback();
      return { charge, alreadyPaid: true };
    }

    const paid = amountPaid ?? Number(charge.amount);
    const notes = [];
    if (charge.status === "cancelado") {
      notes.push("Pagado después de cancelado: revisar");
    }
    if (Math.abs(Number(paid) - Number(charge.amount)) > 1) {
      notes.push(`Importe distinto al esperado ($${charge.amount}): revisar`);
    }

    await conn.query(
      `UPDATE charges
       SET status = 'pagado', payment_source = ?, mp_payment_id = ?,
           amount_paid = ?, paid_at = UTC_TIMESTAMP(), expires_at = NULL,
           notes = COALESCE(?, notes), created_by = COALESCE(created_by, ?)
       WHERE id = ?`,
      [
        source,
        mpPaymentId,
        paid,
        notes.length ? notes.join(". ") : null,
        userId,
        chargeId,
      ],
    );

    const updated = { ...charge, status: "pagado", payment_source: source };
    const handler = paidHandlers[charge.kind];
    if (handler && charge.status !== "cancelado") {
      await handler(conn, updated);
    }

    await conn.commit();
    return { charge: updated, alreadyPaid: false };
  } catch (error) {
    await conn.rollback();
    if (error.code === "ER_DUP_ENTRY") {
      // El mismo pago de MP ya se aplicó a otro cobro: no se vuelve a usar.
      return { duplicate: true };
    }
    throw error;
  } finally {
    conn.release();
  }
}

// Vence cobros online no pagados (los llama el cron) y avisa a los módulos.
const expiredHandlers = {};
function registerExpiredHandler(kind, handler) {
  expiredHandlers[kind] = handler;
}

async function expirePending() {
  const [rows] = await pool.query(
    `SELECT id, kind, reference_id FROM charges
     WHERE status = 'pendiente' AND expires_at IS NOT NULL AND expires_at < UTC_TIMESTAMP()`,
  );
  for (const row of rows) {
    const [result] = await pool.query(
      "UPDATE charges SET status = 'vencido' WHERE id = ? AND status = 'pendiente'",
      [row.id],
    );
    if (result.affectedRows && expiredHandlers[row.kind]) {
      await expiredHandlers[row.kind](row);
    }
  }
  return rows.length;
}

async function list({ kind, status, from, to, limit = 300 }) {
  let query =
    "SELECT c.*, u.name AS created_by_name FROM charges c LEFT JOIN users u ON u.idusers = c.created_by WHERE 1=1";
  const params = [];
  if (kind) {
    query += " AND c.kind = ?";
    params.push(kind);
  }
  if (status) {
    query += " AND c.status = ?";
    params.push(status);
  }
  if (from) {
    query += " AND c.created_at >= ?";
    params.push(`${from} 00:00:00`);
  }
  if (to) {
    query += " AND c.created_at <= ?";
    params.push(`${to} 23:59:59`);
  }
  query += " ORDER BY c.created_at DESC, c.id DESC LIMIT ?";
  params.push(Math.min(Number(limit) || 300, 1000));
  const [rows] = await pool.query(query, params);
  return rows;
}

module.exports = {
  PENDING_MINUTES,
  registerPaidHandler,
  registerExpiredHandler,
  buildExternalReference,
  parseExternalReference,
  createCharge,
  createCheckout,
  findById,
  findByMercadoPagoId,
  registerSummaryHandler,
  publicSummary,
  markPaid,
  expirePending,
  list,
  httpError,
};
