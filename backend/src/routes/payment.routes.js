const express = require("express");
const router = express.Router();
const paymentController = require("../controllers/payment.controller.js");
const authenticate = require("../middlewares/auth.middleware.js");
const { authorize } = require("../middlewares/role.middleware.js");
const { rateLimit } = require("../middlewares/rateLimit.js");

// La consulta pública por DNI / N° de socio se limita para que no se pueda
// recorrer el padrón completo probando números.
const lookupLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 30,
  keyPrefix: "check-debt",
  message: "Demasiadas consultas seguidas. Esperá unos minutos.",
});

const checkoutLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 20,
  keyPrefix: "checkout",
});

// Consultar estado de cuota por DNI o N° socio
router.get("/check-debt", lookupLimiter, paymentController.checkMemberDebt);

// Crear preferencia de Mercado Pago
router.post(
  "/create-preference",
  checkoutLimiter,
  paymentController.createMemberPaymentPreference,
);

// Confirmación al volver del checkout (respaldo del webhook)
router.post(
  "/confirm-return",
  checkoutLimiter,
  paymentController.confirmPaymentReturn,
);

// Webhook de Mercado Pago (sin límite: lo llama Mercado Pago)
router.post("/webhook", paymentController.handleWebhook);

// --- Administración ---
router.get("/", authenticate, authorize([]), paymentController.listPayments);
// Cobros de pileta, colonia, etc. (caja)
router.get("/charges", authenticate, authorize([]), async (req, res, next) => {
  try {
    const chargeService = require("../services/charge.service.js");
    const dateRe = /^\d{4}-\d{2}-\d{2}$/;
    const { kind, status, from, to } = req.query;
    const rows = await chargeService.list({
      kind: [
        "pool_pass",
        "camp",
        "reservation_deposit",
        "course",
        "other",
      ].includes(kind)
        ? kind
        : null,
      status: ["pendiente", "pagado", "cancelado", "vencido"].includes(status)
        ? status
        : null,
      from: dateRe.test(from || "") ? from : null,
      to: dateRe.test(to || "") ? to : null,
    });
    return res.status(200).json({ status: "success", data: rows });
  } catch (error) {
    next(error);
  }
});

router.post(
  "/reconcile",
  authenticate,
  authorize([]),
  paymentController.reconcilePayment,
);

module.exports = router;
