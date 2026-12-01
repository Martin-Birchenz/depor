const { preferenceClient, paymentClient } = require("../config/mercadopago.js");
const memberRepository = require("../repositories/member.repository.js");

const CUOTA_MENSUAL = Number(process.env.VALOR_CUOTA_SOCIO) || 5000;

function calculateMembersCount(member) {
  if (!member) return 1;

  if (member.category === "familiar") {
    let membersList = [];
    if (typeof member.family_members === "string") {
      try {
        membersList = JSON.parse(member.family_members);
      } catch {
        membersList = [];
      }
    } else if (Array.isArray(member.family_members)) {
      membersList = member.family_members;
    }
    return 1 + (Array.isArray(membersList) ? membersList.length : 0);
  }
  return 1;
}

// Función compartida e idempotente para acreditar un pago aprobado
async function processApprovedPayment(paymentId) {
  if (!paymentId) return { processed: false, reason: "missing_id" };

  const alreadyProcessed = await memberRepository.isPaymentProcessed(paymentId);
  if (alreadyProcessed) {
    return { processed: true, alreadyExisted: true };
  }

  const payment = await paymentClient.get({ id: String(paymentId) });

  if (payment && payment.status === "approved") {
    const externalRef = payment.external_reference;

    if (externalRef && externalRef.startsWith("member_fee:")) {
      const parts = externalRef.split(":");
      const memberId = parts[1];
      const months = parts[2] ? Number(parts[2]) : 1;

      await memberRepository.extendMonths(memberId, months);
      await memberRepository.recordProcessedPayment(
        paymentId,
        memberId,
        months,
        payment.transaction_amount,
      );

      console.log(
        `[MP Acreditado] Pago ${paymentId} acreditado al socio ID ${memberId} (+${months} mes/es).`,
      );
      return { processed: true, memberId, months };
    }
  }

  return { processed: false, status: payment?.status || "unknown" };
}

class PaymentController {
  // 1. Consultar estado societario para pago
  async checkMemberDebt(req, res, next) {
    try {
      const { identifier } = req.query;

      if (!identifier) {
        return res
          .status(400)
          .json({ message: "Debe ingresar un DNI o N° de socio." });
      }

      const trimmed = String(identifier).trim();

      let member = await memberRepository.findByDni(trimmed);

      if (!member && !isNaN(trimmed)) {
        member = await memberRepository.findByMemberNumber(Number(trimmed));
      }

      if (!member) {
        return res.status(404).json({
          message: "No se encontró ningún socio con ese documento o número.",
        });
      }

      const today = new Date().toLocaleDateString("en-CA", {
        timeZone: "America/Argentina/Buenos_Aires",
      });

      let isUpToDate = false;

      if (member.category === "honorario") {
        isUpToDate = true;
      } else if (member.status === "debtor") {
        isUpToDate = false;
      } else if (member.paid_until) {
        const paidDate =
          member.paid_until instanceof Date
            ? member.paid_until.toISOString().split("T")[0]
            : String(member.paid_until).split("T")[0];
        isUpToDate = paidDate >= today;
      } else if (member.status === "active") {
        isUpToDate = true;
      }

      const totalMembersInPlan = calculateMembersCount(member);
      const monthlyFee =
        member.category === "honorario"
          ? 0
          : CUOTA_MENSUAL * totalMembersInPlan;

      return res.status(200).json({
        id: member.idmembers || member.id,
        idmembers: member.idmembers || member.id,
        firstName: member.first_name || member.firstName,
        lastName: member.last_name || member.lastName,
        dni: member.dni,
        memberNumber:
          member.member_number || member.idmembers || member.id || 1,
        category: member.category,
        totalMembers: totalMembersInPlan,
        monthlyFee: monthlyFee,
        paidUntil: member.paid_until,
        isUpToDate: isUpToDate,
        status: isUpToDate ? "active" : "debtor",
        statusLabel: isUpToDate ? "Al Día" : "Deudor",
      });
    } catch (error) {
      next(error);
    }
  }

  // 2. Crear preferencia para abonar cuota de socio existente
  async createMemberPaymentPreference(req, res, next) {
    try {
      const { memberId, months = 1 } = req.body;
      const monthsQty = Math.max(1, Number(months));

      const member = await memberRepository.findById(memberId);
      if (!member) {
        return res.status(404).json({ message: "Socio no encontrado" });
      }

      if (member.category === "honorario") {
        return res.status(400).json({
          message: "Los socios honorarios están exentos del pago de cuota.",
        });
      }

      const totalMembersInPlan = calculateMembersCount(member);
      const monthlyRate = CUOTA_MENSUAL * totalMembersInPlan;
      const totalAmount = monthlyRate * monthsQty;

      const title =
        member.category === "familiar"
          ? `Cuota Grupo Familiar (${totalMembersInPlan} integrantes - ${monthsQty} mes/es) - El Depor`
          : `Cuota Social (${monthsQty} mes/es) - El Depor`;

      const frontendUrl = (
        process.env.FRONTEND_URL || "http://localhost:5173"
      ).replace(/\/$/, "");
      const backendUrl = (process.env.BACKEND_URL || "").replace(/\/$/, "");

      const payerData = {
        name: member.first_name || "Socio",
        surname: member.last_name || "Depor",
      };

      if (member.email && member.email.includes("@")) {
        payerData.email = member.email.trim();
      }

      const preferenceBody = {
        items: [
          {
            id: `fee_${member.idmembers || member.id}`,
            title: title,
            quantity: 1,
            unit_price: Number(totalAmount),
            currency_id: "ARS",
          },
        ],
        payer: payerData,
        external_reference: `member_fee:${member.idmembers || member.id}:${monthsQty}`,
        back_urls: {
          success: `${frontendUrl}/socios?status=success`,
          failure: `${frontendUrl}/socios?status=failure`,
          pending: `${frontendUrl}/socios?status=pending`,
        },
      };

      if (frontendUrl.startsWith("https://")) {
        preferenceBody.auto_return = "approved";
      }

      if (backendUrl && backendUrl.startsWith("https://")) {
        preferenceBody.notification_url = `${backendUrl}/api/payments/webhook`;
      }

      const preference = await preferenceClient.create({
        body: preferenceBody,
      });

      return res.status(200).json({
        initPoint: preference.init_point,
        sandboxInitPoint: preference.sandbox_init_point,
        totalAmount,
        months: monthsQty,
      });
    } catch (error) {
      console.error("Error creando preferencia MP:", error);
      next(error);
    }
  }

  // 3. Confirmación al volver de Mercado Pago (Frontend -> Backend)
  async confirmPaymentReturn(req, res, next) {
    try {
      const { paymentId } = req.body;
      if (!paymentId) {
        return res.status(400).json({ message: "Falta paymentId" });
      }

      const result = await processApprovedPayment(paymentId);
      return res.status(200).json(result);
    } catch (error) {
      console.error("Error confirmando retorno MP:", error);
      next(error);
    }
  }

  // 4. Webhook de Mercado Pago (Idempotente)
  async handleWebhook(req, res) {
    res.status(200).send("OK");

    try {
      const topic =
        req.query?.topic ||
        req.query?.type ||
        req.body?.type ||
        req.body?.topic;
      const paymentId =
        req.query?.["data.id"] || req.query?.id || req.body?.data?.id;

      if (topic === "payment" && paymentId) {
        await processApprovedPayment(paymentId);
      }
    } catch (error) {
      console.error("Error en Webhook Mercado Pago:", error);
    }
  }
}

module.exports = new PaymentController();
