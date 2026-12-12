const { Router } = require("express");
const settings = require("../services/settings.service.js");
const authenticate = require("../middlewares/auth.middleware.js");
const { authorize } = require("../middlewares/role.middleware.js");
const { sendSuccess } = require("../middlewares/responseHandler.js");

const router = Router();

// Precios y datos visibles en la web pública.
router.get("/public", async (req, res, next) => {
  try {
    return sendSuccess(res, await settings.getPublic());
  } catch (error) {
    next(error);
  }
});

// Configuración completa: lectura para todo el personal, edición solo
// administración / secretaría.
router.get("/", authenticate, async (req, res, next) => {
  try {
    return sendSuccess(res, await settings.getAll());
  } catch (error) {
    next(error);
  }
});

router.put("/:section", authenticate, authorize([]), async (req, res, next) => {
  try {
    const updated = await settings.update(
      req.params.section,
      req.body,
      req.user?.userId ?? null,
    );
    return sendSuccess(res, updated, "Configuración guardada");
  } catch (error) {
    next(error);
  }
});

module.exports = router;
