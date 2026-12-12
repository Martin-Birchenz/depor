const pool = require("../config/db.js");
const booking = require("../services/booking.service.js");
const { createSalonReservationSchema } = require("../schemas/salon.schema.js");

const SHIFT_HOURS = {
  mediodia: { start: "11:00", end: "17:00" },
  noche: { start: "19:00", end: "05:00" },
  completo: { start: "10:00", end: "05:00" },
};

const getSalonFacilities = async (req, res, next) => {
  try {
    const [facilities] = await pool.query(
      "SELECT * FROM facilities WHERE sport_type = 'salon_parrilla' AND is_active = 1",
    );
    res.json(facilities);
  } catch (error) {
    next(error);
  }
};

const getSalonReservations = async (req, res, next) => {
  try {
    const { month, year } = req.query;
    let query = `
      SELECT r.*, f.name AS facility_name, m.dni AS member_dni
      FROM reservations r
      JOIN facilities f ON r.facility_id = f.idfacilities
      LEFT JOIN members m ON r.member_id = m.idmembers
      WHERE f.sport_type = 'salon_parrilla'
    `;
    const params = [];

    if (month && year) {
      query +=
        " AND MONTH(r.reservation_date) = ? AND YEAR(r.reservation_date) = ?";
      params.push(month, year);
    }

    query += " ORDER BY r.reservation_date ASC, r.start_time ASC";

    const [rows] = await pool.query(query, params);
    res.json(rows);
  } catch (error) {
    next(error);
  }
};

// La jornada se deduce del horario de inicio guardado (antes se buscaba la
// palabra "noche"/"completo" dentro de las notas, y una nota como "cena de
// noche" bloqueaba el turno equivocado).
const shiftFromStart = (startTime) => {
  const start = booking.normalizeTime(startTime);
  return (
    Object.keys(SHIFT_HOURS).find((k) => SHIFT_HOURS[k].start === start) ||
    "completo"
  );
};

const createSalonReservation = async (req, res, next) => {
  try {
    const parsedData = createSalonReservationSchema.parse(req.body);
    const hours = SHIFT_HOURS[parsedData.shift];
    const notes =
      `Jornada: ${parsedData.shift}. ${parsedData.notes || ""}`.trim();

    const id = await booking.createReservation({
      sportType: "salon_parrilla",
      data: {
        ...parsedData,
        start_time: hours.start,
        end_time: hours.end,
        notes,
      },
      userId: req.user?.userId,
      reservationType: "evento",
      conflictMessage:
        "El sector ya se encuentra reservado para esa jornada/turno",
      conflictCheck: (existing) =>
        existing.some((r) => {
          const shift = shiftFromStart(r.start_time);
          return (
            shift === "completo" ||
            parsedData.shift === "completo" ||
            shift === parsedData.shift
          );
        }),
    });

    res.status(201).json({ message: "Alquiler reservado con éxito", id });
  } catch (error) {
    next(error);
  }
};

const updateSalonReservationStatus = async (req, res, next) => {
  try {
    const { status } = req.body;
    await booking.updateReservationStatus({
      id: req.params.id,
      status,
      sportType: "salon_parrilla",
    });
    res.json({ message: `Alquiler actualizado a ${status}` });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getSalonFacilities,
  getSalonReservations,
  createSalonReservation,
  updateSalonReservationStatus,
};
