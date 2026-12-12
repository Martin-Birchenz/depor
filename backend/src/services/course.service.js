// Cursos y escuelitas: cualquier actividad con profesor, horario, cupo y
// cuota mensual (natación, tenis, fútbol infantil, patín, gimnasia...).
// Las cuotas se generan una vez por mes y se pagan en el club o online.
const pool = require("../config/db.js");
const chargeService = require("./charge.service.js");
const { todayAR, toDateStr } = require("../utils/dates.js");
const { findMembershipByDni, cleanDni } = require("../utils/membership.js");

const httpError = chargeService.httpError;
const PERIOD_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

const currentPeriod = () => todayAR().slice(0, 7);

function feeFor(course, isMember) {
  return Number(isMember ? course.member_monthly_fee : course.monthly_fee) || 0;
}

// ---------- Cursos ----------

async function listCourses({
  onlyPublic = false,
  includeInactive = false,
} = {}) {
  let query = `
    SELECT c.*,
      (SELECT COUNT(*) FROM course_enrollments e WHERE e.course_id = c.id AND e.status = 'activo') AS enrolled,
      (SELECT COUNT(*) FROM course_enrollments e WHERE e.course_id = c.id AND e.status = 'lista_espera') AS waitlist
    FROM courses c WHERE 1=1`;
  if (!includeInactive) query += " AND c.is_active = 1";
  if (onlyPublic) query += " AND c.is_public = 1";
  query += " ORDER BY c.discipline, c.name";
  const [rows] = await pool.query(query);
  return rows.map((c) => ({
    ...c,
    enrolled: Number(c.enrolled),
    waitlist: Number(c.waitlist),
    available: Math.max(0, c.capacity - Number(c.enrolled)),
  }));
}

function publicCourse(c) {
  return {
    id: c.id,
    name: c.name,
    discipline: c.discipline,
    coach_name: c.coach_name,
    description: c.description,
    schedule: c.schedule,
    age_range: c.age_range,
    monthly_fee: Number(c.monthly_fee),
    member_monthly_fee: Number(c.member_monthly_fee),
    available: c.available,
    capacity: c.capacity,
  };
}

async function saveCourse(data, id = null) {
  const fields = [
    "name",
    "discipline",
    "coach_name",
    "description",
    "schedule",
    "age_range",
    "capacity",
    "monthly_fee",
    "member_monthly_fee",
    "is_public",
    "is_active",
  ];
  const values = fields.map((f) =>
    typeof data[f] === "boolean" ? (data[f] ? 1 : 0) : (data[f] ?? null),
  );
  if (id) {
    const [result] = await pool.query(
      `UPDATE courses SET ${fields.map((f) => `${f} = ?`).join(", ")} WHERE id = ?`,
      [...values, id],
    );
    if (!result.affectedRows) throw httpError(404, "Curso no encontrado");
    return id;
  }
  const [result] = await pool.query(
    `INSERT INTO courses (${fields.join(", ")}) VALUES (${fields.map(() => "?").join(", ")})`,
    values,
  );
  return result.insertId;
}

async function getCourse(id, conn = pool) {
  const [rows] = await conn.query("SELECT * FROM courses WHERE id = ?", [id]);
  if (!rows[0]) throw httpError(404, "Curso no encontrado");
  return rows[0];
}

// ---------- Inscripciones ----------

/**
 * Inscribe a una persona. Si no hay cupo queda en lista de espera. Genera la
 * cuota del mes en curso. Inscripción pública: si el curso tiene cuota y hay
 * Mercado Pago, devuelve el link para pagar el primer mes.
 */
async function enroll(courseId, input, { publicForm = false } = {}) {
  const dni = cleanDni(input.dni);
  if (dni.length < 6) throw httpError(400, "DNI inválido");

  const membership = await findMembershipByDni(dni);
  const guardianMembership =
    !membership?.upToDate && input.guardianDni
      ? await findMembershipByDni(input.guardianDni)
      : null;
  const isMember = Boolean(
    membership?.upToDate || guardianMembership?.upToDate,
  );
  const memberId =
    membership?.member?.idmembers ??
    guardianMembership?.member?.idmembers ??
    null;

  const conn = await pool.getConnection();
  let enrollmentId;
  let status;
  let fee = null;
  let course;
  try {
    await conn.beginTransaction();
    // Bloquea el curso para que dos inscripciones simultáneas no pasen el cupo.
    const [rows] = await conn.query(
      "SELECT * FROM courses WHERE id = ? FOR UPDATE",
      [courseId],
    );
    course = rows[0];
    if (!course || !course.is_active || (publicForm && !course.is_public)) {
      throw httpError(404, "Curso no disponible");
    }

    const [[{ n }]] = await conn.query(
      "SELECT COUNT(*) AS n FROM course_enrollments WHERE course_id = ? AND status = 'activo'",
      [courseId],
    );
    status = Number(n) >= course.capacity ? "lista_espera" : "activo";

    try {
      const [result] = await conn.query(
        `INSERT INTO course_enrollments
          (course_id, student_name, student_dni, birth_date, guardian_name, phone,
           email, medical_notes, member_id, status, source)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          courseId,
          input.studentName.trim(),
          dni,
          input.birthDate || null,
          input.guardianName || null,
          input.phone.trim(),
          input.email || null,
          input.medicalNotes || null,
          memberId,
          status,
          publicForm ? "online" : "panel",
        ],
      );
      enrollmentId = result.insertId;
    } catch (error) {
      if (error.code === "ER_DUP_ENTRY") {
        throw httpError(409, "Esa persona ya está inscripta en este curso.");
      }
      throw error;
    }

    if (status === "activo") {
      const amount = feeFor(course, isMember);
      if (amount > 0) {
        const [result] = await conn.query(
          "INSERT INTO course_fees (enrollment_id, period, amount) VALUES (?, ?, ?)",
          [enrollmentId, currentPeriod(), amount],
        );
        fee = { id: result.insertId, amount };
      }
    }
    await conn.commit();
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }

  let checkoutUrl = null;
  if (publicForm && fee && process.env.MERCADO_PAGO_ACCESS_TOKEN) {
    try {
      checkoutUrl = await createFeeCheckout(fee.id, { dni });
    } catch (error) {
      console.error("No se pudo crear el pago del curso:", error.message);
    }
  }

  return {
    enrollmentId,
    status,
    isMember,
    firstFee: fee ? fee.amount : 0,
    checkoutUrl,
    course: course.name,
  };
}

async function listEnrollments(courseId, period = currentPeriod()) {
  const [rows] = await pool.query(
    `SELECT e.*, f.id AS fee_id, f.amount AS fee_amount, f.status AS fee_status,
            f.payment_source AS fee_source,
            (SELECT COUNT(*) FROM course_fees pf
              WHERE pf.enrollment_id = e.id AND pf.status = 'pendiente' AND pf.period < ?) AS overdue_fees
     FROM course_enrollments e
     LEFT JOIN course_fees f ON f.enrollment_id = e.id AND f.period = ?
     WHERE e.course_id = ?
     ORDER BY FIELD(e.status, 'activo', 'lista_espera', 'baja'), e.student_name`,
    [period, period, courseId],
  );
  return rows.map((r) => ({
    ...r,
    birth_date: toDateStr(r.birth_date),
    overdue_fees: Number(r.overdue_fees),
  }));
}

async function setEnrollmentStatus(id, status) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query(
      `SELECT e.*, c.capacity FROM course_enrollments e JOIN courses c ON c.id = e.course_id
       WHERE e.id = ? FOR UPDATE`,
      [id],
    );
    const enrollment = rows[0];
    if (!enrollment) throw httpError(404, "Inscripción no encontrada");

    if (status === "activo" && enrollment.status !== "activo") {
      const [[{ n }]] = await conn.query(
        "SELECT COUNT(*) AS n FROM course_enrollments WHERE course_id = ? AND status = 'activo'",
        [enrollment.course_id],
      );
      if (Number(n) >= enrollment.capacity) {
        throw httpError(
          409,
          "El curso no tiene cupo. Ampliá el cupo o da de baja a alguien.",
        );
      }
    }
    await conn.query("UPDATE course_enrollments SET status = ? WHERE id = ?", [
      status,
      id,
    ]);
    // Al dar de baja se anulan las cuotas futuras o del mes sin pagar.
    if (status === "baja") {
      await conn.query(
        "UPDATE course_fees SET status = 'anulado' WHERE enrollment_id = ? AND status = 'pendiente' AND period >= ?",
        [id, currentPeriod()],
      );
    }
    await conn.commit();
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

// ---------- Cuotas ----------

/**
 * Genera las cuotas de un mes para todas las inscripciones activas.
 * Es idempotente: si ya existe la cuota de ese mes no se duplica.
 */
async function generateMonthlyFees(period = currentPeriod()) {
  if (!PERIOD_RE.test(period))
    throw httpError(400, "Período inválido (AAAA-MM)");
  const [enrollments] = await pool.query(
    `SELECT e.id, e.student_dni, e.member_id, c.monthly_fee, c.member_monthly_fee
     FROM course_enrollments e JOIN courses c ON c.id = e.course_id
     WHERE e.status = 'activo' AND c.is_active = 1`,
  );
  let created = 0;
  for (const e of enrollments) {
    const membership = await findMembershipByDni(e.student_dni);
    let isMember = Boolean(membership?.upToDate);
    if (!isMember && e.member_id) {
      const [[m]] = await pool.query(
        "SELECT * FROM members WHERE idmembers = ?",
        [e.member_id],
      );
      const { isMemberUpToDate } = require("../utils/membership.js");
      isMember = isMemberUpToDate(m);
    }
    const amount = feeFor(e, isMember);
    if (amount <= 0) continue;
    const [result] = await pool.query(
      `INSERT IGNORE INTO course_fees (enrollment_id, period, amount) VALUES (?, ?, ?)`,
      [e.id, period, amount],
    );
    created += result.affectedRows;
  }
  return { period, created };
}

async function payFee(feeId, paymentMethod) {
  const [result] = await pool.query(
    `UPDATE course_fees SET status = 'pagado', payment_source = ?, paid_at = UTC_TIMESTAMP()
     WHERE id = ? AND status = 'pendiente'`,
    [paymentMethod, feeId],
  );
  if (!result.affectedRows)
    throw httpError(409, "La cuota no existe o ya no está pendiente");
  // Si había un cobro online pendiente para esta cuota, se cancela.
  await pool.query(
    "UPDATE charges SET status = 'cancelado' WHERE kind = 'course' AND reference_id = ? AND status = 'pendiente'",
    [feeId],
  );
}

async function createFeeCheckout(feeId, { dni = null } = {}) {
  const [rows] = await pool.query(
    `SELECT f.*, e.student_name, e.student_dni, e.phone, e.email, c.name AS course_name
     FROM course_fees f
     JOIN course_enrollments e ON e.id = f.enrollment_id
     JOIN courses c ON c.id = e.course_id
     WHERE f.id = ?`,
    [feeId],
  );
  const fee = rows[0];
  // Desde la web hay que indicar el DNI del alumno (evita recorrer cuotas
  // ajenas cambiando el número).
  if (!fee || (dni !== null && fee.student_dni !== cleanDni(dni))) {
    throw httpError(404, "Cuota no encontrada");
  }
  if (fee.status !== "pendiente")
    throw httpError(409, "La cuota ya está paga o anulada");

  // Reutiliza un cobro pendiente si ya existe (evita duplicados).
  const [existing] = await pool.query(
    "SELECT id FROM charges WHERE kind = 'course' AND reference_id = ? AND status = 'pendiente' LIMIT 1",
    [feeId],
  );
  const chargeId =
    existing[0]?.id ||
    (await chargeService.createCharge(null, {
      kind: "course",
      referenceId: fee.id,
      description: `${fee.course_name} ${fee.period}: ${fee.student_name}`,
      amount: Number(fee.amount),
      payerName: fee.student_name,
      payerDni: fee.student_dni,
      payerPhone: fee.phone,
      payerEmail: fee.email,
    }));
  const charge = await chargeService.findById(chargeId);
  return chargeService.createCheckout(charge, "/pileta/cursos");
}

// Consulta pública por DNI: cuotas pendientes (datos mínimos).
async function pendingFeesByDni(dni) {
  const clean = cleanDni(dni);
  if (clean.length < 6) throw httpError(400, "DNI inválido");
  const [rows] = await pool.query(
    `SELECT f.id, f.period, f.amount, c.name AS course_name, e.student_name
     FROM course_fees f
     JOIN course_enrollments e ON e.id = f.enrollment_id
     JOIN courses c ON c.id = e.course_id
     WHERE e.student_dni = ? AND f.status = 'pendiente'
     ORDER BY f.period`,
    [clean],
  );
  return rows.map((r) => ({
    id: r.id,
    period: r.period,
    amount: Number(r.amount),
    course: r.course_name,
    // Solo nombre de pila: la consulta es pública.
    student: String(r.student_name).split(" ")[0],
  }));
}

chargeService.registerPaidHandler("course", async (conn, charge) => {
  await conn.query(
    `UPDATE course_fees SET status = 'pagado', payment_source = 'mercadopago',
            charge_id = ?, paid_at = UTC_TIMESTAMP()
     WHERE id = ? AND status IN ('pendiente', 'anulado')`,
    [charge.id, charge.reference_id],
  );
});

chargeService.registerSummaryHandler("course", async (charge) => {
  const [rows] = await pool.query(
    `SELECT f.period, f.status, c.name AS course_name
     FROM course_fees f JOIN course_enrollments e ON e.id = f.enrollment_id
     JOIN courses c ON c.id = e.course_id WHERE f.id = ?`,
    [charge.reference_id],
  );
  return rows[0]
    ? {
        courseFee: {
          course: rows[0].course_name,
          period: rows[0].period,
          status: rows[0].status,
        },
      }
    : {};
});

// ---------- Asistencia ----------

async function getAttendance(courseId, date) {
  const [rows] = await pool.query(
    `SELECT e.id AS enrollment_id, e.student_name, a.present
     FROM course_enrollments e
     LEFT JOIN course_attendance a ON a.enrollment_id = e.id AND a.class_date = ?
     WHERE e.course_id = ? AND e.status = 'activo'
     ORDER BY e.student_name`,
    [date, courseId],
  );
  return rows.map((r) => ({
    ...r,
    present: r.present == null ? null : Boolean(r.present),
  }));
}

async function saveAttendance(courseId, date, entries, userId) {
  const [valid] = await pool.query(
    "SELECT id FROM course_enrollments WHERE course_id = ? AND status = 'activo'",
    [courseId],
  );
  const ids = new Set(valid.map((v) => v.id));
  let saved = 0;
  for (const entry of entries) {
    if (!ids.has(Number(entry.enrollmentId))) continue;
    await pool.query(
      `INSERT INTO course_attendance (enrollment_id, class_date, present, created_by)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE present = VALUES(present), created_by = VALUES(created_by)`,
      [entry.enrollmentId, date, entry.present ? 1 : 0, userId],
    );
    saved++;
  }
  return saved;
}

// Resumen de cobranza del mes para el panel.
async function monthSummary(period = currentPeriod()) {
  const [rows] = await pool.query(
    `SELECT c.id, c.name,
            COUNT(f.id) AS fees,
            SUM(f.status = 'pagado') AS paid,
            COALESCE(SUM(CASE WHEN f.status = 'pagado' THEN f.amount END), 0) AS collected,
            COALESCE(SUM(CASE WHEN f.status = 'pendiente' THEN f.amount END), 0) AS pending
     FROM courses c
     LEFT JOIN course_enrollments e ON e.course_id = c.id
     LEFT JOIN course_fees f ON f.enrollment_id = e.id AND f.period = ?
     WHERE c.is_active = 1
     GROUP BY c.id, c.name ORDER BY c.name`,
    [period],
  );
  return rows.map((r) => ({
    ...r,
    fees: Number(r.fees),
    paid: Number(r.paid || 0),
    collected: Number(r.collected),
    pending: Number(r.pending),
  }));
}

module.exports = {
  currentPeriod,
  feeFor,
  listCourses,
  publicCourse,
  saveCourse,
  getCourse,
  enroll,
  listEnrollments,
  setEnrollmentStatus,
  generateMonthlyFees,
  payFee,
  createFeeCheckout,
  pendingFeesByDni,
  getAttendance,
  saveAttendance,
  monthSummary,
};
