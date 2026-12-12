const { Router } = require("express");
const campRegistrationController = require("../controllers/campRegistration.controller");
const validate = require("../middlewares/validate.middleware");
const authenticate = require("../middlewares/auth.middleware");
const { optionalAuthenticate } = require("../middlewares/auth.middleware");
const { rateLimit } = require("../middlewares/rateLimit");
const { authorize } = require("../middlewares/role.middleware");
const {
  createCampRegistrationSchema,
  updateCampRegistrationStatusSchema,
  campPaymentSchema,
} = require("../schemas/campRegistration.schema");

const router = Router();

const signupLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 20,
  keyPrefix: "camp-signup",
});

router.get("/availability", (req, res, next) =>
  campRegistrationController.availability(req, res, next),
);

router.post(
  "/",
  signupLimiter,
  optionalAuthenticate,
  validate(createCampRegistrationSchema),
  (req, res, next) => campRegistrationController.create(req, res, next),
);

router.post(
  "/:id/payments",
  authenticate,
  authorize(["pileta"]),
  validate(campPaymentSchema),
  (req, res, next) =>
    campRegistrationController.registerPayment(req, res, next),
);

router.get("/", authenticate, authorize(["pileta"]), (req, res, next) =>
  campRegistrationController.getAll(req, res, next),
);

router.patch(
  "/:id/status",
  authenticate,
  authorize(["pileta"]),
  validate(updateCampRegistrationStatusSchema),
  (req, res, next) => campRegistrationController.updateStatus(req, res, next),
);

module.exports = router;
