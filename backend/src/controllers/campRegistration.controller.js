const campRegistrationService = require("../services/campRegistration.service");
const { sendSuccess } = require("../middlewares/responseHandler");
const { STAFF_ROLES } = require("../middlewares/role.middleware");

class CampRegistrationController {
  async create(req, res, next) {
    try {
      // El personal de pileta inscribe como secretaría (queda confirmado).
      const isStaff = Boolean(
        req.user && [...STAFF_ROLES, "pileta"].includes(req.user.role),
      );
      const registration = await campRegistrationService.register(req.body, {
        isStaff,
      });
      return sendSuccess(
        res,
        registration,
        registration.waitlisted
          ? "El turno está completo: quedó en lista de espera"
          : "Inscripción registrada",
        201,
      );
    } catch (error) {
      next(error);
    }
  }
  async availability(req, res, next) {
    try {
      return sendSuccess(res, await campRegistrationService.getAvailability());
    } catch (error) {
      next(error);
    }
  }
  async registerPayment(req, res, next) {
    try {
      const updated = await campRegistrationService.registerPayment(
        Number(req.params.id),
        req.body,
        req.user?.userId ?? null,
      );
      return sendSuccess(
        res,
        updated,
        "Pago registrado y vacante confirmada",
        201,
      );
    } catch (error) {
      next(error);
    }
  }
  async getAll(req, res, next) {
    try {
      const { status, search } = req.query;
      const registrations = await campRegistrationService.getRegistrations({
        status,
        search,
      });
      return sendSuccess(
        res,
        registrations,
        "Registrations found successfully",
        200,
      );
    } catch (error) {
      next(error);
    }
  }
  async updateStatus(req, res, next) {
    try {
      const { id } = req.params;
      const { status } = req.body;
      const updated = await campRegistrationService.updateStatus(id, status);
      return sendSuccess(
        res,
        updated,
        "Registration status updated successfully",
        200,
      );
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new CampRegistrationController();
