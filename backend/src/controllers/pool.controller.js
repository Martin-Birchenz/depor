const poolService = require("../services/pool.service.js");
const { sendSuccess } = require("../middlewares/responseHandler.js");

const toEmail = (v) => (v && String(v).trim() ? String(v).trim() : null);

class PoolController {
  // Público: precio según DNI (socio al día o no).
  async quote(req, res, next) {
    try {
      const { tipo, dni } = req.query;
      const q = await poolService.quote(String(tipo || ""), String(dni || ""));
      return sendSuccess(res, {
        tipo: q.tipo,
        nombre: q.nombre,
        entradas: q.entradas,
        price: q.price,
        isMember: q.isMember,
        memberWithDebt: q.memberWithDebt,
      });
    } catch (error) {
      next(error);
    }
  }

  // Público: compra online con Mercado Pago.
  async buy(req, res, next) {
    try {
      const result = await poolService.sellPass(
        { ...req.body, email: toEmail(req.body.email) },
        { staff: false },
      );
      return sendSuccess(
        res,
        result,
        "Abono reservado. Completá el pago.",
        201,
      );
    } catch (error) {
      next(error);
    }
  }

  // Ventanilla: venta cobrada en el momento.
  async sell(req, res, next) {
    try {
      const result = await poolService.sellPass(
        { ...req.body, email: toEmail(req.body.email) },
        {
          staff: true,
          userId: req.user?.userId ?? null,
          paymentMethod: req.body.paymentMethod,
        },
      );
      return sendSuccess(res, result, "Abono vendido", 201);
    } catch (error) {
      next(error);
    }
  }

  async checkIn(req, res, next) {
    try {
      const result = await poolService.checkIn(
        req.body.identifier,
        req.user?.userId ?? null,
      );
      return sendSuccess(
        res,
        result,
        result.allowed ? "Ingreso registrado" : "Ingreso rechazado",
      );
    } catch (error) {
      next(error);
    }
  }

  async listPasses(req, res, next) {
    try {
      const { search, status } = req.query;
      const rows = await poolService.listPasses({
        search: search ? String(search).trim().slice(0, 60) : null,
        status: ["pendiente_pago", "activo", "anulado"].includes(status)
          ? status
          : null,
      });
      return sendSuccess(res, rows);
    } catch (error) {
      next(error);
    }
  }

  async annul(req, res, next) {
    try {
      await poolService.annulPass(Number(req.params.id));
      return sendSuccess(res, null, "Abono anulado");
    } catch (error) {
      next(error);
    }
  }

  async summary(req, res, next) {
    try {
      const date = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date || "")
        ? req.query.date
        : undefined;
      return sendSuccess(res, await poolService.todaySummary(date));
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new PoolController();
