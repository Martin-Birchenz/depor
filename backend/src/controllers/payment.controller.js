const { preferenceClient } = require("../config/mercadopago.js");
const memberRepository = require("../repositories/member.repository.js");
const paymentRepository = require("../repositories/payment.repository.js");
const paymentService = require("../services/payment.service.js");
const chargeService = require("../services/charge.service.js");
const {
  monthlyFeeFor,
  membersInPlan,
  normalizePaymentMonths,
  ALLOWED_PAYMENT_MONTHS,
} = require("../utils/fees.js");
const { toDateStr } = require("../utils/dates.js");
const { isMemberUpToDate } = require("../utils/membership.js");

// La consulta es pública (cualquiera puede probar números de socio), así que
// se devuelven los datos mínimos para que la persona se reconozca: nombre,
// inicial del apellido y los últimos 3 dígitos del DNI.
function maskDni(dni) {
  const digits = String(dni || "").replace(/\D/g, "");
  return digits.length > 3 ? `•••${digits.slice(-3)}` : "•••";
}

function maskLastName(lastName) {
  const clean = String(lastName || "").trim();
  return clean ? `${clean[0].toUpperCase()}.` : "";
}

function trimUrl(url) {
  return (url || "").trim().replace(/\/$/, "");
}

class PaymentController {
  // 1. Consulta pública del estado de cuota por DNI o N° de socio.
  async checkMemberDebt(req, res, next) {
    try {
      const identifier = String(req.query.identifier || "").trim();
      if (!identifier || identifier.length > 20) {
        return res
          .status(400)
          .json({ message: "Debe ingresar un DNI o N° de socio." });
      }

      let member = await memberRepository.findByDni(identifier);
      if (!member && /^\d{1,6}$/.test(identifier)) {
        member = await memberRepository.findByMemberNumber(Number(identifier));
      }

      if (!member || member.status === "inactive") {
        return res.status(404).json({
          message:
            "No se encontró ningún socio activo con ese documento o número.",
        });
      }

      const isUpToDate = isMemberUpToDate(member);
      return res.status(200).json({
        id: member.idmembers,
        idmembers: member.idmembers,
        firstName: member.first_name,
        lastName: maskLastName(member.last_name),
        dni: maskDni(member.dni),
        memberNumber: member.member_number,
        category: member.category,
        totalMembers: membersInPlan(member),
        monthlyFee: monthlyFeeFor(member),
        allowedMonths: ALLOWED_PAYMENT_MONTHS,
        paidUntil: toDateStr(member.paid_until),
        isUpToDate,
        status: isUpToDate ? "active" : "debtor",
        statusLabel: isUpToDate ? "Al Día" : "Deudor",
        onlinePaymentsEnabled: paymentService.isMercadoPagoConfigured(),
      });
    } catch (error) {
      next(error);
    }
  }

  // 2. Crear preferencia de Checkout Pro para abonar la cuota.
  async createMemberPaymentPreference(req, res, next) {
    try {
      if (!paymentService.isMercadoPagoConfigured()) {
        return res.status(503).json({
          message:
            "El pago online no está disponible en este momento. Podés abonar en secretaría.",
        });
      }

      const memberId = Number(req.body?.memberId);
      const months = normalizePaymentMonths(req.body?.months ?? 1);
      if (!Number.isInteger(memberId) || memberId <= 0) {
        return res.status(400).json({ message: "Socio inválido." });
      }
      if (!months) {
        return res.status(400).json({
          message: `Cantidad de meses inválida. Opciones: ${ALLOWED_PAYMENT_MONTHS.join(", ")}.`,
        });
      }

      const member = await memberRepository.findById(memberId);
      if (!member || member.status === "inactive") {
        return res.status(404).json({ message: "Socio no encontrado" });
      }
      if (member.category === "honorario") {
        return res.status(400).json({
          message: "Los socios honorarios están exentos del pago de cuota.",
        });
      }

      const people = membersInPlan(member);
      const monthlyRate = monthlyFeeFor(member);
      const totalAmount = monthlyRate * months;

      const title =
        member.category === "familiar"
          ? `Cuota Grupo Familiar (${people} integrantes - ${months} mes/es) - El Depor`
          : `Cuota Social (${months} mes/es) - El Depor`;

      const frontendUrl =
        trimUrl(process.env.FRONTEND_URL) || "http://localhost:5173";
      const backendUrl = trimUrl(process.env.BACKEND_URL);
      // Parámetro propio "mp=retorno": Mercado Pago agrega sus propios
      // parámetros (status, collection_status, payment_id) y antes el nuestro
      // "status=success" se pisaba con el suyo.
      const returnUrl = `${frontendUrl}/socios?mp=retorno`;

      const payer = {
        name: member.first_name || "Socio",
        surname: member.last_name || "",
      };
      if (member.email && member.email.includes("@")) {
        payer.email = member.email.trim();
      }

      const body = {
        items: [
          {
            id: `fee_${member.idmembers}`,
            title,
            description: `Socio N° ${member.member_number ?? member.idmembers}`,
            category_id: "services",
            quantity: 1,
            unit_price: Number(totalAmount),
            currency_id: "ARS",
          },
        ],
        payer,
        external_reference: paymentService.buildExternalReference(
          member.idmembers,
          months,
        ),
        statement_descriptor: (
          process.env.MP_STATEMENT_DESCRIPTOR || "CLUB DEPOR"
        ).slice(0, 22),
        metadata: { member_id: member.idmembers, months },
        back_urls: {
          success: returnUrl,
          failure: returnUrl,
          pending: returnUrl,
        },
        // La preferencia vence a las 48 h: si cambia el valor de la cuota no
        // queda un link viejo cobrando el monto anterior.
        expires: true,
        expiration_date_to: new Date(
          Date.now() + 48 * 3600 * 1000,
        ).toISOString(),
      };

      if (frontendUrl.startsWith("https://")) body.auto_return = "approved";
      if (backendUrl.startsWith("https://")) {
        body.notification_url = `${backendUrl}/api/payments/webhook`;
      } else {
        console.warn(
          "[MP] BACKEND_URL no es https: la preferencia se crea SIN notification_url y el pago dependerá del retorno del navegador.",
        );
      }

      const preference = await preferenceClient.create({ body });

      const useSandbox = process.env.MERCADO_PAGO_USE_SANDBOX === "true";
      return res.status(200).json({
        initPoint: useSandbox
          ? preference.sandbox_init_point
          : preference.init_point,
        sandboxInitPoint: preference.sandbox_init_point,
        totalAmount,
        months,
      });
    } catch (error) {
      console.error("Error creando preferencia MP:", error?.message || error);
      const err = new Error(
        "No se pudo generar el link de pago. Probá de nuevo en unos minutos.",
      );
      err.statusCode = 502;
      next(err);
    }
  }

  // 3. Confirmación al volver del checkout (respaldo del webhook).
  async confirmPaymentReturn(req, res, next) {
    try {
      const paymentId = String(req.body?.paymentId || "").trim();
      if (!/^\d+$/.test(paymentId)) {
        return res.status(400).json({ message: "Falta paymentId" });
      }
      const result = await paymentService.processMercadoPagoPayment(paymentId);
      const charge =
        result.processed && result.chargeId
          ? await chargeService.publicSummary(result.chargeId)
          : null;
      return res.status(200).json({
        processed: Boolean(result.processed),
        status: result.status || (result.processed ? "approved" : "unknown"),
        paidUntil: result.paidUntil || null,
        charge,
      });
    } catch (error) {
      console.error("Error confirmando retorno MP:", error?.message || error);
      next(error);
    }
  }

  // 4. Webhook de Mercado Pago. Se responde 200 solo después de procesar:
  // si algo falla devolvemos 500 y Mercado Pago reintenta (antes se
  // respondía 200 de entrada y un error dejaba el pago sin acreditar).
  async handleWebhook(req, res) {
    try {
      if (!paymentService.verifyWebhookSignature(req)) {
        return res.status(401).send("invalid signature");
      }

      const topic =
        req.query?.type ||
        req.query?.topic ||
        req.body?.type ||
        req.body?.topic;
      const paymentId =
        req.query?.["data.id"] || req.body?.data?.id || req.query?.id;

      if (topic === "payment" && paymentId) {
        await paymentService.processMercadoPagoPayment(paymentId);
      }
      return res.status(200).send("OK");
    } catch (error) {
      console.error("Error en Webhook Mercado Pago:", error?.message || error);
      return res.status(500).send("error");
    }
  }

  // 5. (Staff) Reprocesar un pago por ID: para cuando un socio muestra el
  // comprobante y el webhook no llegó.
  async reconcilePayment(req, res, next) {
    try {
      const paymentId = String(req.body?.paymentId || "").trim();
      if (!/^\d+$/.test(paymentId)) {
        return res
          .status(400)
          .json({ message: "Ingresá el número de operación de Mercado Pago." });
      }
      const result = await paymentService.processMercadoPagoPayment(paymentId);
      const messages = {
        not_member_fee:
          "El pago existe pero no corresponde a ningún cobro del sistema.",
        member_not_found: "El pago corresponde a un socio que ya no existe.",
        not_found: "No se encontró ese pago en Mercado Pago.",
      };
      return res.status(200).json({
        ...result,
        message: result.alreadyProcessed
          ? "Ese pago ya estaba acreditado."
          : result.processed && result.chargeId
            ? "Pago acreditado al cobro correspondiente."
            : result.processed
              ? `Pago acreditado. La cuota vence el ${result.paidUntil}.`
              : messages[result.reason] ||
                `El pago no está aprobado (estado: ${result.status || "desconocido"}).`,
      });
    } catch (error) {
      if (error?.status === 404 || error?.cause?.status === 404) {
        return res
          .status(404)
          .json({ message: "No se encontró ese pago en Mercado Pago." });
      }
      next(error);
    }
  }

  // 6. (Staff) Listado de cobros de cuota para conciliar con Mercado Pago.
  async listPayments(req, res, next) {
    try {
      const { from, to, source } = req.query;
      const dateRe = /^\d{4}-\d{2}-\d{2}$/;
      const rows = await paymentRepository.findRecent({
        from: dateRe.test(from || "") ? from : null,
        to: dateRe.test(to || "") ? to : null,
        source: ["mercadopago", "secretaria", "plan_adelantado"].includes(
          source,
        )
          ? source
          : null,
      });
      return res.status(200).json({ status: "success", data: rows });
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new PaymentController();
module.exports.maskDni = maskDni;
module.exports.isMemberUpToDate = isMemberUpToDate;
