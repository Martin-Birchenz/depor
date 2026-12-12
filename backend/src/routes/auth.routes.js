const { Router } = require("express");
const authController = require("../controllers/auth.controller.js");
const validate = require("../middlewares/validate.middleware.js");
const authenticate = require("../middlewares/auth.middleware.js");
const { optionalAuthenticate } = require("../middlewares/auth.middleware.js");
const { requireSuperAdmin } = require("../middlewares/role.middleware.js");
const {
  loginSchema,
  registerUserSchema,
} = require("../schemas/auth.schema.js");
const { sendSuccess } = require("../middlewares/responseHandler.js");
const { rateLimit } = require("../middlewares/rateLimit.js");

const router = Router();

// Frena ataques de fuerza bruta contra las cuentas del panel.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  keyPrefix: "login",
  message: "Demasiados intentos de ingreso. Esperá 15 minutos.",
});

router.post("/login", loginLimiter, validate(loginSchema), (req, res, next) =>
  authController.login(req, res, next),
);

router.post(
  "/register",
  optionalAuthenticate,
  validate(registerUserSchema),
  (req, res, next) => authController.register(req, res, next),
);

router.get("/me", authenticate, (req, res) => {
  return sendSuccess(res, req.user, "Usuario autenticado correctamente");
});

router.get("/admin-only", authenticate, requireSuperAdmin, (req, res) => {
  return sendSuccess(
    res,
    { secret: "Información sensible de administración" },
    "Acceso permitido",
  );
});

module.exports = router;
