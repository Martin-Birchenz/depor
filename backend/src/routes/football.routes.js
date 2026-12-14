const { Router } = require("express");
const footballController = require("../controllers/football.controller.js");
const authenticate = require("../middlewares/auth.middleware.js");
const { authorize } = require("../middlewares/role.middleware.js");
const validate = require("../middlewares/validate.middleware.js");
const {
  playerSchema,
  insuranceSchema,
  transferSchema,
  transferUpdateSchema,
  tournamentSchema,
  tournamentPlayerSchema,
  jerseySchema,
} = require("../schemas/football.schema.js");

const router = Router();
const c = (method) => (req, res, next) =>
  footballController[method](req, res, next);

router.use(authenticate);
router.use(authorize(["futbol"]));

// Plantel y seguro social
router.get("/players", c("getPlayers"));
router.post("/players", validate(playerSchema), c("createPlayer"));
router.put("/players/:id", validate(playerSchema), c("updatePlayer"));
router.patch(
  "/players/:id/insurance",
  validate(insuranceSchema),
  c("updateInsurance"),
);
router.delete("/players/:id", c("deletePlayer"));

// Pases (fichajes, préstamos y bajas)
router.get("/transfers", c("getTransfers"));
router.post("/transfers", validate(transferSchema), c("createTransfer"));
router.patch(
  "/transfers/:id",
  validate(transferUpdateSchema),
  c("updateTransfer"),
);
router.delete("/transfers/:id", c("deleteTransfer"));

// Gastos y cierre de caja
router.get("/expenses", c("getExpenses"));
router.post("/expenses", c("createExpense"));
router.post("/expenses/close", c("closeExpensesSession"));

// Listas de buena fe por torneo
router.get("/tournaments", c("getTournaments"));
router.post("/tournaments", validate(tournamentSchema), c("createTournament"));
router.put(
  "/tournaments/:id",
  validate(tournamentSchema),
  c("updateTournament"),
);
router.delete("/tournaments/:id", c("deleteTournament"));
router.post(
  "/tournaments/:id/players",
  validate(tournamentPlayerSchema),
  c("addPlayerToTournament"),
);
router.post(
  "/tournaments/:id/players/available",
  c("addAvailableToTournament"),
);
router.patch(
  "/tournaments/:id/players/:playerId",
  validate(jerseySchema),
  c("setJersey"),
);
router.delete(
  "/tournaments/:id/players/:playerId",
  c("removePlayerFromTournament"),
);

module.exports = router;
