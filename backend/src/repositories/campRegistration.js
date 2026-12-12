const pool = require("../config/db.js");

class CampRegistrationRepository {
  // Columnas disponibles (las migraciones 001 y 002 agregan algunas). Si
  // todavía no se corrieron, la preinscripción sigue funcionando sin ellas.
  async availableColumns() {
    if (this._columns) return this._columns;
    const [rows] = await pool.query(
      `SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'camp_registrations'`,
    );
    this._columns = new Set(rows.map((r) => r.name));
    return this._columns;
  }

  async hasPaymentSupport() {
    const cols = await this.availableColumns();
    return cols.has("amount") && cols.has("charge_id");
  }

  async create(data, conn = pool) {
    const cols = await this.availableColumns();
    const fields = {
      minor_full_name: data.minorFullName,
      minor_birth_date: data.minorBirthDate,
      guardian_name: data.guardianName,
      guardian_phone: data.guardianPhone,
      medical_notes: data.medicalNotes || null,
      status: data.status || "pendiente",
      shift: data.shift || "mañana",
      is_member: data.isMember ? 1 : 0,
      minor_dni: data.dni || null,
      guardian_email: data.guardianEmail || null,
      amount: data.amount ?? null,
    };
    const columns = Object.keys(fields).filter(
      (c) =>
        cols.has(c) ||
        [
          "minor_full_name",
          "minor_birth_date",
          "guardian_name",
          "guardian_phone",
          "medical_notes",
          "status",
          "shift",
          "is_member",
        ].includes(c),
    );
    const query = `INSERT INTO camp_registrations (${columns.join(", ")})
      VALUES (${columns.map(() => "?").join(", ")})`;
    const [result] = await conn.query(
      query,
      columns.map((c) => fields[c]),
    );
    return result.insertId;
  }

  async setCharge(id, chargeId, conn = pool) {
    await conn.query(
      "UPDATE camp_registrations SET charge_id = ? WHERE idcamp_registrations = ?",
      [chargeId, id],
    );
  }

  // Inscriptos que ocupan vacante (pendientes y confirmados) por turno.
  async countOccupied(conn = pool) {
    const [rows] = await conn.query(
      `SELECT shift, COUNT(*) AS n FROM camp_registrations
       WHERE status IN ('pendiente', 'confirmado') GROUP BY shift`,
    );
    return Object.fromEntries(rows.map((r) => [r.shift, Number(r.n)]));
  }

  async findAll({ status, search }) {
    const withPayments = await this.hasPaymentSupport();
    let query = withPayments
      ? `SELECT cr.*, c.status AS payment_status, c.payment_source,
                c.amount_paid, c.paid_at
         FROM camp_registrations cr
         LEFT JOIN charges c ON c.id = cr.charge_id
         WHERE 1=1`
      : `SELECT * FROM camp_registrations cr WHERE 1=1`;

    const params = [];

    if (status) {
      query += ` AND cr.status = ?`;
      params.push(status);
    }

    if (search) {
      query += ` AND (cr.minor_full_name LIKE ? OR cr.guardian_name LIKE ?)`;
      const term = `%${search}%`;
      params.push(term, term);
    }

    query += ` ORDER BY cr.created_at DESC`;

    const [rows] = await pool.execute(query, params);
    return rows;
  }
  async findById(id) {
    const query = `SELECT * FROM camp_registrations WHERE idcamp_registrations = ? LIMIT 1`;
    const [rows] = await pool.execute(query, [id]);
    return rows[0] || null;
  }
  async updateStatus(id, status) {
    const query = `
        UPDATE camp_registrations
        SET status = ?
        WHERE idcamp_registrations = ?
    `;
    const [result] = await pool.execute(query, [status, id]);
    return result.affectedRows > 0;
  }
}

module.exports = new CampRegistrationRepository();
