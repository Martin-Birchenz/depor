const pool = require("../config/db.js");

class CampRegistrationRepository {
  // Las columnas minor_dni y guardian_email las agrega la migración 001. Si
  // todavía no se corrió, la preinscripción sigue funcionando sin ellas.
  async hasExtendedColumns() {
    if (this._extended !== undefined) return this._extended;
    const [rows] = await pool.query(
      `SELECT COUNT(*) AS n FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'camp_registrations'
         AND COLUMN_NAME IN ('minor_dni', 'guardian_email')`,
    );
    this._extended = Number(rows[0].n) === 2;
    return this._extended;
  }

  async create(data) {
    const columns = [
      "minor_full_name",
      "minor_birth_date",
      "guardian_name",
      "guardian_phone",
      "medical_notes",
      "status",
      "shift",
      "is_member",
    ];
    // La preinscripción pública queda "pendiente" hasta que la coordinación
    // confirme la vacante (antes se guardaba "confirmado" directamente,
    // aunque la respuesta y la web decían lo contrario).
    const values = [
      data.minorFullName,
      data.minorBirthDate,
      data.guardianName,
      data.guardianPhone,
      data.medicalNotes || null,
      "pendiente",
      data.shift || "mañana",
      data.isMember ? 1 : 0,
    ];

    if (await this.hasExtendedColumns()) {
      columns.push("minor_dni", "guardian_email");
      values.push(data.dni || null, data.guardianEmail || null);
    }

    const query = `INSERT INTO camp_registrations (${columns.join(", ")})
      VALUES (${columns.map(() => "?").join(", ")})`;
    const [result] = await pool.execute(query, values);
    return result.insertId;
  }
  async findAll({ status, search }) {
    let query = `SELECT * FROM camp_registrations WHERE 1=1`;

    const params = [];

    if (status) {
      query += ` AND status = ?`;
      params.push(status);
    }

    if (search) {
      query += ` AND (minor_full_name LIKE ? OR guardian_name LIKE ?)`;
      const term = `%${search}%`;
      params.push(term, term);
    }

    query += ` ORDER BY created_at DESC`;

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
