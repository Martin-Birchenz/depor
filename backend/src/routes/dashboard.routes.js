const { Router } = require("express");
const dashboardController = require("../controllers/dashboard.controller.js");
const authenticate = require("../middlewares/auth.middleware.js");
const { authorize } = require("../middlewares/role.middleware.js");

const router = Router();

router.use(authenticate);
// Las métricas incluyen datos personales de socios: solo administración.
router.use(authorize([]));

router.get("/metrics", (req, res, next) =>
  dashboardController.getMetrics(req, res, next),
);

module.exports = router;
