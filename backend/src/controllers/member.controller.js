const memberService = require("../services/member.service.js");
const memberRepository = require("../repositories/member.repository.js");
const paymentRepository = require("../repositories/payment.repository.js");
const { sendSuccess } = require("../middlewares/responseHandler.js");
const { STAFF_ROLES } = require("../middlewares/role.middleware.js");

class MemberController {
  async create(req, res, next) {
    try {
      const isStaff = Boolean(req.user && STAFF_ROLES.includes(req.user.role));
      const member = await memberService.registerMember(req.body, { isStaff });
      return sendSuccess(res, member, "Member created successfully", 201);
    } catch (error) {
      next(error);
    }
  }

  async getAll(req, res, next) {
    try {
      const { search, status, category } = req.query;
      const members = await memberService.getMembers({
        search,
        status,
        category,
      });
      return sendSuccess(res, members, "Members found successfully", 200);
    } catch (error) {
      next(error);
    }
  }

  async getByDni(req, res, next) {
    try {
      const { dni } = req.params;
      const member = await memberService.getMemberByDni(dni);
      return sendSuccess(res, member, "Member found successfully", 200);
    } catch (error) {
      next(error);
    }
  }

  async updateStatus(req, res, next) {
    try {
      const { id } = req.params;
      const { status } = req.body;
      const updated = await memberService.updateMemberStatus(id, status);
      return sendSuccess(
        res,
        updated,
        "Member status updated successfully",
        200,
      );
    } catch (error) {
      next(error);
    }
  }

  async applyPrepaidPlan(req, res, next) {
    try {
      const { id } = req.params;
      const { months, planName, amountPaid } = req.body;
      const monthsNum = Number(months);

      if (!Number.isInteger(monthsNum) || monthsNum <= 0 || monthsNum > 120) {
        return res.status(400).json({
          message:
            "La cantidad de meses debe ser un número entero entre 1 y 120",
        });
      }

      const result = await memberRepository.applyPrepaidPlan(id, {
        months: monthsNum,
        planName,
        amountPaid,
        createdBy: req.user?.userId ?? null,
      });
      return res.status(200).json({
        message: `Plan asignado con éxito. Cuota cubierta hasta ${result.paidUntil}`,
        paidUntil: result.paidUntil,
      });
    } catch (error) {
      next(error);
    }
  }

  async getPayments(req, res, next) {
    try {
      const rows = await paymentRepository.findByMember(Number(req.params.id));
      return sendSuccess(res, rows, "Historial de pagos", 200);
    } catch (error) {
      next(error);
    }
  }

  // Cobro en secretaría: extiende el vencimiento y queda registrado en el
  // historial con el usuario que lo cargó.
  async registerManualPayment(req, res, next) {
    try {
      const memberId = Number(req.params.id);
      const { months, amount, paymentMethod, notes } = req.body;
      const result = await paymentRepository.creditMemberMonths({
        memberId,
        months,
        amount,
        source: "secretaria",
        paymentMethod,
        notes,
        createdBy: req.user?.userId ?? null,
      });
      return sendSuccess(
        res,
        result,
        `Pago registrado. La cuota queda cubierta hasta el ${result.paidUntil}.`,
        201,
      );
    } catch (error) {
      next(error);
    }
  }

  async update(req, res, next) {
    try {
      const { id } = req.params;
      const updated = await memberService.updateMember(id, req.body);
      return sendSuccess(res, updated, "Socio actualizado exitosamente", 200);
    } catch (error) {
      next(error);
    }
  }

  async remove(req, res, next) {
    try {
      const { id } = req.params;
      await memberService.deleteMember(id);
      return sendSuccess(
        res,
        null,
        "Socio eliminado definitivamente del padrón",
        200,
      );
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new MemberController();
