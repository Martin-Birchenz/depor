const { Router } = require("express");
const service = require("../services/courtBooking.service.js");
const authenticate = require("../middlewares/auth.middleware.js");
const validate = require("../middlewares/validate.middleware.js");
const { rateLimit } = require("../middlewares/rateLimit.js");
const { sendSuccess } = require("../middlewares/responseHandler.js");
const {
  onlineBookingSchema,
  adminBookingSchema,
  adminStatusSchema,
  adminPaymentSchema,
} = require("../schemas/courtBooking.schema.js");

const router = Router();

const readLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  keyPrefix: "booking-read",
});
const bookLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: Number(process.env.BOOKING_HOURLY_LIMIT) || 10,
  keyPrefix: "booking-create",
  message:
    "Alcanzaste el límite de reservas online por hora. Consultá en el club.",
});

const wrap = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (error) {
    next(error);
  }
};

// --- Público ---
router.get(
  "/availability",
  readLimiter,
  wrap(async (req, res) => {
    sendSuccess(
      res,
      await service.availability(
        String(req.query.sport),
        String(req.query.date),
      ),
    );
  }),
);

router.get(
  "/quote",
  readLimiter,
  wrap(async (req, res) => {
    const q = await service.quote({
      facilityId: Number(req.query.facilityId),
      dni: String(req.query.dni || ""),
    });
    sendSuccess(res, {
      price: q.price,
      deposit: q.deposit,
      isMember: q.isMember,
      memberWithDebt: q.memberWithDebt,
    });
  }),
);

router.post(
  "/",
  bookLimiter,
  validate(onlineBookingSchema),
  wrap(async (req, res) => {
    const result = await service.bookOnline(req.body);
    sendSuccess(
      res,
      result,
      result.checkoutUrl
        ? "Turno reservado: completá el pago de la seña"
        : "Turno reservado",
      201,
    );
  }),
);

// --- Panel (cada rol solo gestiona su disciplina; secretaría y admin todas) ---
router.get(
  "/admin/day",
  authenticate,
  wrap(async (req, res) => {
    const sport = String(req.query.sport);
    if (!service.canManage(req.user, sport)) {
      return res
        .status(403)
        .json({ message: "No tenés permisos para esta disciplina" });
    }
    sendSuccess(res, await service.adminDay(sport, String(req.query.date)));
  }),
);

router.post(
  "/admin",
  authenticate,
  validate(adminBookingSchema),
  wrap(async (req, res) => {
    const result = await service.adminCreate(req.body, req.user);
    sendSuccess(
      res,
      result,
      result.skipped.length
        ? `Se reservaron ${result.created.length} fechas. Ocupadas (salteadas): ${result.skipped.join(", ")}`
        : `Turno reservado${result.created.length > 1 ? ` (${result.created.length} semanas)` : ""}`,
      201,
    );
  }),
);

router.patch(
  "/admin/:id/status",
  authenticate,
  validate(adminStatusSchema),
  wrap(async (req, res) => {
    const result = await service.adminUpdateStatus(
      Number(req.params.id),
      req.body.status,
      req.user,
      {
        cancelSeries: req.body.cancelSeries,
      },
    );
    sendSuccess(res, result, "Reserva actualizada");
  }),
);

router.patch(
  "/admin/:id/payment",
  authenticate,
  validate(adminPaymentSchema),
  wrap(async (req, res) => {
    await service.adminSetPayment(
      Number(req.params.id),
      req.body.paymentMethod,
      req.user,
    );
    sendSuccess(res, null, "Pago actualizado");
  }),
);

module.exports = router;
