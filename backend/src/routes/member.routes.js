const { Router } = require("express");
const memberController = require("../controllers/member.controller.js");
const validate = require("../middlewares/validate.middleware.js");
const authenticate = require("../middlewares/auth.middleware.js");
const { optionalAuthenticate } = require("../middlewares/auth.middleware.js");
const { rateLimit } = require("../middlewares/rateLimit.js");
const { authorize } = require("../middlewares/role.middleware.js");
const {
  createMemberSchema,
  updateMemberSchema,
  updateMemberStatusSchema,
  manualPaymentSchema,
} = require("../schemas/member.schema.js");

const router = Router();

const signupLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 15,
  keyPrefix: "member-signup",
  message: "Se alcanzó el límite de solicitudes de alta. Probá más tarde.",
});

// Alta: pública (formulario "Asociate") o desde el panel. Si quien llama no
// es personal autorizado, el servicio ignora los campos sensibles
// (estado, vencimiento, categoría honoraria/vitalicia, N° de socio, fechas).
router.post(
  "/",
  signupLimiter,
  optionalAuthenticate,
  validate(createMemberSchema),
  (req, res, next) => memberController.create(req, res, next),
);

router.use(authenticate);
router.use(authorize([]));

router.get("/", (req, res, next) => memberController.getAll(req, res, next));
router.put("/:id", validate(updateMemberSchema), (req, res, next) =>
  memberController.update(req, res, next),
);
router.patch(
  "/:id/status",
  validate(updateMemberStatusSchema),
  (req, res, next) => memberController.updateStatus(req, res, next),
);
router.post("/:id/prepaid-plan", (req, res, next) =>
  memberController.applyPrepaidPlan(req, res, next),
);
router.get("/:id/payments", (req, res, next) =>
  memberController.getPayments(req, res, next),
);
router.post("/:id/payments", validate(manualPaymentSchema), (req, res, next) =>
  memberController.registerManualPayment(req, res, next),
);
router.delete("/:id", (req, res, next) =>
  memberController.remove(req, res, next),
);

module.exports = router;
