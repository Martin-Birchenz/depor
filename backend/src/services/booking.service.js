// Lógica común de reservas de canchas y salones. Antes estaba copiada en cada
// controlador (tenis, pádel, pelota paleta, salón) con diferencias entre sí:
// tenis usaba otra fórmula de solapamiento, ninguna validaba que la cancha
// fuera de esa disciplina y dos pedidos simultáneos podían reservar el mismo
// horario.
const pool = require("../config/db.js");

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function httpError(status, message) {
  const error = new Error(message);
  error.statusCode = status;
  return error;
}

function normalizeTime(value) {
  const str = String(value || "").trim();
  // Acepta "9:00" y "09:00:00" y los lleva a "HH:MM".
  const match = /^(\d{1,2}):(\d{2})/.exec(str);
  if (!match) return null;
  const hhmm = `${match[1].padStart(2, "0")}:${match[2]}`;
  // "24:00" se acepta como fin de jornada (turnos hasta la medianoche).
  if (hhmm === "24:00") return hhmm;
  return TIME_RE.test(hhmm) ? hhmm : null;
}

/**
 * Crea una reserva sin solapamientos, dentro de una transacción que bloquea
 * la fila de la instalación: dos pedidos para la misma cancha se atienden de
 * a uno y el segundo ve la reserva del primero.
 *
 * `conflictCheck(existingRows)` permite reglas propias (salón por jornada);
 * por defecto se controla el solapamiento horario [inicio, fin).
 */
async function createReservation({
  sportType,
  data,
  userId,
  reservationType = "casual",
  conflictCheck = null,
  conflictMessage = "La cancha ya está ocupada en ese horario.",
  status = "confirmada",
  extra = {},
  allowAnonymous = false,
  conn: externalConn = null,
}) {
  if (!userId && !allowAnonymous) {
    throw httpError(401, "Usuario no identificado en la sesión");
  }

  const startTime = normalizeTime(data.start_time);
  const endTime = normalizeTime(data.end_time);
  if (!startTime || !endTime) {
    throw httpError(400, "Formato de hora inválido (usá HH:MM).");
  }
  if (!conflictCheck && startTime >= endTime) {
    throw httpError(400, "La hora de fin debe ser posterior a la de inicio.");
  }

  // Con una conexión externa la transacción la maneja quien llama (para
  // crear la reserva y su cobro juntos).
  const conn = externalConn || (await pool.getConnection());
  try {
    if (!externalConn) await conn.beginTransaction();

    const [facilities] = await conn.query(
      `SELECT idfacilities, sport_type, is_active FROM facilities
       WHERE idfacilities = ? FOR UPDATE`,
      [data.facility_id],
    );
    const facility = facilities[0];
    if (!facility || facility.sport_type !== sportType) {
      throw httpError(404, "La cancha o sector no existe en esta disciplina.");
    }
    if (!facility.is_active) {
      throw httpError(400, "La cancha o sector está deshabilitado.");
    }

    const [existing] = await conn.query(
      `SELECT idreservations, start_time, end_time, notes FROM reservations
       WHERE facility_id = ? AND reservation_date = ? AND status != 'cancelada'`,
      [data.facility_id, data.reservation_date],
    );

    const hasConflict = conflictCheck
      ? conflictCheck(existing)
      : existing.some((r) => {
          const s = normalizeTime(r.start_time);
          const e = normalizeTime(r.end_time);
          return s && e && s < endTime && e > startTime;
        });

    if (hasConflict) throw httpError(409, conflictMessage);

    const columns = [
      "facility_id",
      "user_id",
      "member_id",
      "client_name",
      "client_phone",
      "reservation_date",
      "start_time",
      "end_time",
      "reservation_type",
      "final_price",
      "payment_method",
      "status",
      "notes",
      ...Object.keys(extra),
    ];
    const [result] = await conn.query(
      `INSERT INTO reservations (${columns.join(", ")})
       VALUES (${columns.map(() => "?").join(", ")})`,
      [
        data.facility_id,
        userId || null,
        data.member_id || null,
        data.client_name,
        data.client_phone,
        data.reservation_date,
        startTime,
        endTime,
        reservationType,
        data.final_price,
        data.payment_method || "pendiente",
        status,
        data.notes ? String(data.notes).slice(0, 255) : null,
        ...Object.values(extra),
      ],
    );

    if (!externalConn) await conn.commit();
    return result.insertId;
  } catch (error) {
    if (!externalConn) await conn.rollback();
    throw error;
  } finally {
    if (!externalConn) conn.release();
  }
}

/**
 * Cambia el estado de una reserva solo si pertenece a la disciplina del
 * módulo (antes, desde el módulo de tenis se podía cancelar un turno de pádel
 * o un alquiler del salón).
 */
async function updateReservationStatus({ id, status, sportType }) {
  if (
    !["confirmada", "cancelada", "completada", "pendiente_pago"].includes(
      status,
    )
  ) {
    throw httpError(400, "Estado de reserva inválido");
  }
  const [result] = await pool.query(
    `UPDATE reservations r
     JOIN facilities f ON f.idfacilities = r.facility_id
     SET r.status = ?
     WHERE r.idreservations = ? AND f.sport_type = ?`,
    [status, id, sportType],
  );
  if (result.affectedRows === 0) {
    throw httpError(404, "Reserva no encontrada en esta disciplina");
  }
}

module.exports = {
  createReservation,
  updateReservationStatus,
  normalizeTime,
  httpError,
};
