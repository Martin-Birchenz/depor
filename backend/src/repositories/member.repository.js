const pool = require("../config/db.js");
const { todayAR } = require("../utils/dates.js");

class MemberRepository {
  async getNextMemberNumber() {
    const query = `SELECT MAX(member_number) as maxNumber FROM members`;
    const [rows] = await pool.execute(query);
    const maxNum = rows[0]?.maxNumber;
    return maxNum ? Number(maxNum) + 1 : 1;
  }

  async findByDni(dni) {
    const query = `
      SELECT idmembers, dni, cuit, birth_date, first_name, last_name, phone, address, email, photo_url, 
             status, paid_until, prepaid_plan, category, tutor_info, family_members, 
             member_number, created_at 
      FROM members 
      WHERE dni = ? 
      LIMIT 1
    `;
    const [rows] = await pool.execute(query, [dni]);
    return rows[0] || null;
  }

  async findByMemberNumber(memberNumber) {
    const query = `
      SELECT idmembers, dni, cuit, birth_date, first_name, last_name, phone, address, email, photo_url, 
             status, paid_until, prepaid_plan, category, tutor_info, family_members, 
             member_number, created_at 
      FROM members 
      WHERE member_number = ? 
      LIMIT 1
    `;
    const [rows] = await pool.execute(query, [memberNumber]);
    return rows[0] || null;
  }

  async findById(id) {
    const query = `
      SELECT idmembers, dni, cuit, birth_date, first_name, last_name, phone, address, email, photo_url, 
             status, paid_until, prepaid_plan, category, tutor_info, family_members, 
             member_number, created_at 
      FROM members 
      WHERE idmembers = ? 
      LIMIT 1
    `;
    const [rows] = await pool.execute(query, [id]);
    return rows[0] || null;
  }

  async create(data) {
    const memberNum = data.memberNumber ?? (await this.getNextMemberNumber());
    const paidUntil = data.paidUntil || null;

    const query = `
      INSERT INTO members (
        dni, cuit, birth_date, first_name, last_name, phone, address, email, photo_url, 
        status, paid_until, prepaid_plan, category, tutor_info, family_members, member_number, created_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    let createdAtFormatted;
    if (data.createdAt) {
      const datePart = data.createdAt.split("T")[0];
      createdAtFormatted = `${datePart} 12:00:00`;
    } else {
      const now = new Date();
      createdAtFormatted = now.toISOString().slice(0, 19).replace("T", " ");
    }

    const birthDate = data.birthDate ? data.birthDate.split("T")[0] : null;

    const params = [
      data.dni ?? null,
      data.cuit ?? null,
      birthDate,
      data.firstName ?? data.first_name ?? null,
      data.lastName ?? data.last_name ?? null,
      data.phone ?? null,
      data.address ?? null,
      data.email ?? null,
      data.photoUrl ?? data.photo_url ?? null,
      data.status ?? "active",
      paidUntil,
      data.prepaidPlan ? JSON.stringify(data.prepaidPlan) : null,
      data.category ?? "general",
      data.tutorInfo ? JSON.stringify(data.tutorInfo) : null,
      data.familyMembers ? JSON.stringify(data.familyMembers) : null,
      memberNum,
      createdAtFormatted,
    ];

    const [result] = await pool.execute(query, params);
    return { insertId: result.insertId, memberNumber: memberNum };
  }

  async findAll({ search, status, category }) {
    let query = `
      SELECT idmembers, dni, cuit, birth_date, first_name, last_name, phone, address, email, photo_url, 
             status, paid_until, prepaid_plan, category, tutor_info, family_members, 
             member_number, created_at 
      FROM members 
      WHERE 1=1 `;

    const params = [];

    if (status && status !== "todos") {
      query += ` AND status = ?`;
      params.push(status);
    }

    if (category && category !== "todas") {
      query += ` AND category = ?`;
      params.push(category);
    }

    if (search) {
      query += ` AND (dni LIKE ? OR first_name LIKE ? OR last_name LIKE ? OR cuit LIKE ? OR phone LIKE ?)`;
      const term = `%${search}%`;
      params.push(term, term, term, term, term);
    }

    query += " ORDER BY last_name ASC, first_name ASC";

    const [rows] = await pool.execute(query, params);
    return rows;
  }

  async update(id, data) {
    const fields = [];
    const params = [];

    if (data.dni !== undefined) {
      fields.push("dni = ?");
      params.push(data.dni);
    }
    if (data.cuit !== undefined) {
      fields.push("cuit = ?");
      params.push(data.cuit || null);
    }
    if (data.birthDate !== undefined || data.birth_date !== undefined) {
      fields.push("birth_date = ?");
      const bDate = data.birthDate || data.birth_date;
      params.push(bDate ? bDate.split("T")[0] : null);
    }
    if (data.firstName !== undefined || data.first_name !== undefined) {
      fields.push("first_name = ?");
      params.push(data.firstName || data.first_name);
    }
    if (data.lastName !== undefined || data.last_name !== undefined) {
      fields.push("last_name = ?");
      params.push(data.lastName || data.last_name);
    }
    if (data.phone !== undefined) {
      fields.push("phone = ?");
      params.push(data.phone);
    }
    if (data.address !== undefined) {
      fields.push("address = ?");
      params.push(data.address || null);
    }
    if (data.email !== undefined) {
      fields.push("email = ?");
      params.push(data.email || null);
    }
    if (data.photoUrl !== undefined || data.photo_url !== undefined) {
      fields.push("photo_url = ?");
      params.push(data.photoUrl || data.photo_url || null);
    }
    if (data.category !== undefined) {
      fields.push("category = ?");
      params.push(data.category);
    }
    if (data.memberNumber !== undefined && data.memberNumber !== null) {
      fields.push("member_number = ?");
      params.push(Number(data.memberNumber));
    }
    if (data.createdAt !== undefined || data.created_at !== undefined) {
      const cDate = (data.createdAt || data.created_at).split("T")[0];
      fields.push("created_at = ?");
      params.push(`${cDate} 12:00:00`);
    }
    if (data.paidUntil !== undefined || data.paid_until !== undefined) {
      fields.push("paid_until = ?");
      params.push(data.paidUntil || data.paid_until || null);
    }
    if (data.tutorInfo !== undefined) {
      fields.push("tutor_info = ?");
      params.push(data.tutorInfo ? JSON.stringify(data.tutorInfo) : null);
    }
    if (data.familyMembers !== undefined) {
      fields.push("family_members = ?");
      params.push(
        data.familyMembers ? JSON.stringify(data.familyMembers) : null,
      );
    }

    if (fields.length === 0) return true;

    params.push(id);
    const query = `UPDATE members SET ${fields.join(", ")} WHERE idmembers = ?`;
    const [result] = await pool.execute(query, params);
    return result.affectedRows > 0;
  }

  async updateStatus(id, status) {
    const query = `UPDATE members SET status = ? WHERE idmembers = ?`;
    const [result] = await pool.execute(query, [status, id]);
    return result.affectedRows > 0;
  }

  async deleteById(id) {
    const query = `DELETE FROM members WHERE idmembers = ?`;
    const [result] = await pool.execute(query, [id]);
    return result.affectedRows > 0;
  }

  // Plan de pago adelantado: extiende el vencimiento y lo registra en el
  // historial de pagos (antes no quedaba constancia del cobro).
  async applyPrepaidPlan(
    id,
    { months, planName, amountPaid, createdBy = null },
  ) {
    const paymentRepository = require("./payment.repository.js");
    const member = await this.findById(id);
    if (!member) {
      const error = new Error("Socio no encontrado");
      error.statusCode = 404;
      throw error;
    }

    const name = planName || "Plan Adelantado de Obras";
    const result = await paymentRepository.creditMemberMonths({
      memberId: Number(id),
      months: Number(months),
      amount: Number(amountPaid) || 0,
      source: "plan_adelantado",
      notes: name,
      createdBy,
    });

    const planDetail = {
      planName: name,
      monthsPrepaid: Number(months),
      amountPaid: Number(amountPaid) || 0,
      appliedAt: new Date().toISOString(),
      paidUntil: result.paidUntil,
    };
    await pool.execute(
      "UPDATE members SET prepaid_plan = ? WHERE idmembers = ?",
      [JSON.stringify(planDetail), id],
    );
    return { success: true, paidUntil: result.paidUntil };
  }

  // Actualiza a deudores a quienes tienen paid_until vencido o NULL (excepto honorarios)
  async updateExpiredMemberships({ includeNullPaidUntil = true } = {}) {
    const argDate = todayAR();

    let query;
    let params;

    if (includeNullPaidUntil) {
      query = `
        UPDATE members 
        SET status = 'debtor' 
        WHERE category != 'honorario' 
          AND status = 'active' 
          AND (paid_until IS NULL OR paid_until < ?)
      `;
      params = [argDate];
    } else {
      query = `
        UPDATE members 
        SET status = 'debtor' 
        WHERE category != 'honorario' 
          AND status = 'active' 
          AND paid_until IS NOT NULL 
          AND paid_until < ?
      `;
      params = [argDate];
    }

    const [result] = await pool.execute(query, params);
    return result.affectedRows;
  }
}

module.exports = new MemberRepository();
