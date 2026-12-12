const { Router } = require("express");
const poolController = require("../controllers/pool.controller.js");
const authenticate = require("../middlewares/auth.middleware.js");
const { authorize } = require("../middlewares/role.middleware.js");
const validate = require("../middlewares/validate.middleware.js");
const { rateLimit } = require("../middlewares/rateLimit.js");
const {
  buyPassSchema,
  sellPassSchema,
  checkInSchema,
} = require("../schemas/pool.schema.js");

const router = Router();

const publicLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 40,
  keyPrefix: "pool-public",
});

// --- Público ---
router.get("/quote", publicLimiter, (req, res, next) =>
  poolController.quote(req, res, next),
);
router.post("/buy", publicLimiter, validate(buyPassSchema), (req, res, next) =>
  poolController.buy(req, res, next),
);

// --- Personal de pileta / administración ---
router.use(authenticate, authorize(["pileta"]));
router.post("/sell", validate(sellPassSchema), (req, res, next) =>
  poolController.sell(req, res, next),
);
router.post("/checkin", validate(checkInSchema), (req, res, next) =>
  poolController.checkIn(req, res, next),
);
router.get("/passes", (req, res, next) =>
  poolController.listPasses(req, res, next),
);
router.patch("/passes/:id/annul", (req, res, next) =>
  poolController.annul(req, res, next),
);
router.get("/summary", (req, res, next) =>
  poolController.summary(req, res, next),
);

module.exports = router;
