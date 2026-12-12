const pool = require("../config/db.js");
const booking = require("../services/booking.service.js");
const {
  createPelotaPaletaReservationSchema,
  createBuffetProductSchema,
  createBuffetSaleSchema,
} = require("../schemas/pelotaPaleta.schema.js");

const getPelotaPaletaCourts = async (req, res, next) => {
  try {
    const [courts] = await pool.query(
      "SELECT * FROM facilities WHERE sport_type = 'pelota_paleta' AND is_active = 1",
    );
    res.json(courts);
  } catch (error) {
    next(error);
  }
};

const getPelotaPaletaReservations = async (req, res, next) => {
  try {
    const { date } = req.query;
    let query = `
      SELECT r.*, f.name AS court_name, m.dni AS member_dni
      FROM reservations r
      JOIN facilities f ON r.facility_id = f.idfacilities
      LEFT JOIN members m ON r.member_id = m.idmembers
      WHERE f.sport_type = 'pelota_paleta'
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

const createPelotaPaletaReservation = async (req, res, next) => {
  try {
    const parsedData = createPelotaPaletaReservationSchema.parse(req.body);
    const id = await booking.createReservation({
      sportType: "pelota_paleta",
      data: parsedData,
      userId: req.user?.userId,
      reservationType: "casual",
      conflictMessage:
        "La cancha de Pelota Paleta ya se encuentra ocupada en ese horario.",
    });
    res.status(201).json({ message: "Turno reservado con éxito", id });
  } catch (error) {
    next(error);
  }
};

const updateReservationStatus = async (req, res, next) => {
  try {
    const { status } = req.body;
    await booking.updateReservationStatus({
      id: req.params.id,
      status,
      sportType: "pelota_paleta",
    });
    res.json({ message: `Turno actualizado a ${status}` });
  } catch (error) {
    next(error);
  }
};

const getBuffetProducts = async (req, res, next) => {
  try {
    const [products] = await pool.query(
      "SELECT * FROM canteen_products WHERE point_of_sale = 'pelota_paleta' AND is_active = 1 ORDER BY name ASC",
    );
    res.json(products);
  } catch (error) {
    next(error);
  }
};

const createBuffetProduct = async (req, res, next) => {
  try {
    const data = createBuffetProductSchema.parse(req.body);
    const [result] = await pool.query(
      `INSERT INTO canteen_products (name, category, point_of_sale, cost_price, sale_price, stock, is_active)
       VALUES (?, ?, 'pelota_paleta', ?, ?, ?, 1)`,
      [data.name, data.category, data.cost_price, data.sale_price, data.stock],
    );
    res
      .status(201)
      .json({ message: "Producto añadido al buffet", id: result.insertId });
  } catch (error) {
    next(error);
  }
};

const createBuffetSale = async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    const data = createBuffetSaleSchema.parse(req.body);
    await connection.beginTransaction();

    // Precios tomados de la base, no del navegador: antes el total y los
    // subtotales llegaban del cliente y podían no coincidir con el precio real.
    const items = [];
    for (const item of data.items) {
      const [rows] = await connection.query(
        `SELECT id, sale_price FROM canteen_products
         WHERE id = ? AND point_of_sale = 'pelota_paleta' AND is_active = 1
         FOR UPDATE`,
        [item.product_id],
      );
      if (!rows.length) {
        const error = new Error(
          `Producto ${item.product_id} no disponible en el buffet`,
        );
        error.statusCode = 400;
        throw error;
      }
      const unitPrice = Number(rows[0].sale_price);
      items.push({
        productId: item.product_id,
        quantity: item.quantity,
        unitPrice,
        subtotal: unitPrice * item.quantity,
      });
    }

    const totalAmount = items.reduce((sum, it) => sum + it.subtotal, 0);

    const [saleResult] = await connection.query(
      `INSERT INTO canteen_sales (total_amount, payment_method, point_of_sale, notes)
       VALUES (?, ?, 'pelota_paleta', ?)`,
      [totalAmount, data.payment_method, data.notes || null],
    );
    const saleId = saleResult.insertId;

    for (const it of items) {
      await connection.query(
        `INSERT INTO canteen_sale_items (sale_id, product_id, quantity, unit_price, subtotal)
         VALUES (?, ?, ?, ?, ?)`,
        [saleId, it.productId, it.quantity, it.unitPrice, it.subtotal],
      );
      await connection.query(
        "UPDATE canteen_products SET stock = GREATEST(0, stock - ?) WHERE id = ?",
        [it.quantity, it.productId],
      );
    }

    await connection.commit();
    res
      .status(201)
      .json({ message: "Venta registrada con éxito", saleId, totalAmount });
  } catch (error) {
    await connection.rollback();
    next(error);
  } finally {
    connection.release();
  }
};

const getBuffetRecentSales = async (req, res, next) => {
  try {
    const [sales] = await pool.query(
      `SELECT s.*, DATE_FORMAT(s.created_at, '%Y-%m-%d %H:%i') as formatted_date
       FROM canteen_sales s
       WHERE s.point_of_sale = 'pelota_paleta'
       ORDER BY s.created_at DESC
       LIMIT 15`,
    );
    res.json(sales);
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getPelotaPaletaCourts,
  getPelotaPaletaReservations,
  createPelotaPaletaReservation,
  updateReservationStatus,
  getBuffetProducts,
  createBuffetProduct,
  createBuffetSale,
  getBuffetRecentSales,
};
