const express = require("express");
const router = express.Router();
const communicationController = require("../controllers/communication.controller.js");
const authenticate = require("../middlewares/auth.middleware.js");
const { authorize } = require("../middlewares/role.middleware.js");

router.use(authenticate);
router.use(authorize(["adminBirchenz", "secretaria"]));

// Enviar recordatorios de cobro a socios con cuota vencida
router.post(
  "/send-debtor-reminders",
  communicationController.sendDebtorReminders,
);

// Enviar campaña de obras o proyectos a los socios
router.post(
  "/broadcast-campaign",
  communicationController.sendBroadcastCampaign,
);

module.exports = router;
