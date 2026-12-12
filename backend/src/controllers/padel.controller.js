const pool = require("../config/db.js");
const booking = require("../services/booking.service.js");
const { createPadelReservationSchema } = require("../schemas/padel.schema.js");

const getPadelCourts = async (req, res, next) => {
  try {
    const [courts] = await pool.query(
      "SELECT * FROM facilities WHERE sport_type = 'padel' AND is_active = 1",
    );
    res.json(courts);
  } catch (error) {
    next(error);
  }
};

const getPadelReservations = async (req, res, next) => {
  try {
    const { date } = req.query;
    let query = `
      SELECT r.*, f.name AS court_name, m.dni AS member_dni
      FROM reservations r
      JOIN facilities f ON r.facility_id = f.idfacilities
      LEFT JOIN members m ON r.member_id = m.idmembers
      WHERE f.sport_type = 'padel'
    `;
    const params = [];

    if (date) {
      query += " AND r.reservation_date = ?";
      params.push(date);
    }

    query += " ORDER BY r.reservation_date DESC, r.start_time ASC";

    const [rows] = await pool.query(query, params);
    res.json(rows);
  } catch (error) {
    next(error);
  }
};

const createPadelReservation = async (req, res, next) => {
  try {
    const parsedData = createPadelReservationSchema.parse(req.body);
    const id = await booking.createReservation({
      sportType: "padel",
      data: parsedData,
      userId: req.user?.userId,
      reservationType: "casual",
      conflictMessage:
        "La cancha ya está ocupada en ese horario. Por favor elegí otro turno.",
    });
    res.status(201).json({ message: "Turno de pádel reservado con éxito", id });
  } catch (error) {
    next(error);
  }
};

const updatePadelReservationStatus = async (req, res, next) => {
  try {
    const { status } = req.body;
    await booking.updateReservationStatus({
      id: req.params.id,
      status,
      sportType: "padel",
    });
    res.json({ message: `Turno actualizado a ${status}` });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getPadelCourts,
  getPadelReservations,
  createPadelReservation,
  updatePadelReservationStatus,
};
