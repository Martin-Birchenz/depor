const {
  WebhookSignatureValidator,
  InvalidWebhookSignatureError,
} = require("mercadopago");
const { paymentClient } = require("../config/mercadopago.js");
const memberRepository = require("../repositories/member.repository.js");
const paymentRepository = require("../repositories/payment.repository.js");
const { monthlyFeeFor, normalizePaymentMonths } = require("../utils/fees.js");
const chargeService = require("./charge.service.js");

const REF_PREFIX = "member_fee";

function buildExternalReference(memberId, months) {
  return `${REF_PREFIX}:${memberId}:${months}`;
}

function parseExternalReference(ref) {
  if (typeof ref !== "string") return null;
  const [prefix, memberId, months] = ref.split(":");
  if (prefix !== REF_PREFIX) return null;
  const id = Number(memberId);
  const m = normalizePaymentMonths(months ?? 1);
  if (!Number.isInteger(id) || id <= 0 || !m) return null;
  return { memberId: id, months: m };
}

function isMercadoPagoConfigured() {
  return Boolean(process.env.MERCADO_PAGO_ACCESS_TOKEN);
}

/**
 * Verifica la firma x-signature de un webhook de Mercado Pago.
 * - Si no hay MERCADO_PAGO_WEBHOOK_SECRET configurado, no valida (aviso en log).
 * - Si la notificación no trae firma (formato IPN viejo), se acepta: de todos
 *   modos el pago se vuelve a consultar a la API de Mercado Pago con nuestro
 *   token, así que una notificación falsa no puede acreditar nada.
 * Devuelve false solo si la firma existe y no coincide.
 */
function verifyWebhookSignature(req) {
  const secret = process.env.MERCADO_PAGO_WEBHOOK_SECRET;
  const xSignature = req.headers["x-signature"];
  if (!secret || !xSignature) return true;

  try {
    WebhookSignatureValidator.validate({
      xSignature,
      xRequestId: req.headers["x-request-id"],
      dataId: req.query?.["data.id"] ?? req.body?.data?.id,
      secret,
    });
    return true;
  } catch (error) {
    if (error instanceof InvalidWebhookSignatureError) {
      console.warn(
        `[MP webhook] Firma inválida (${error.reason}) request-id=${error.requestId || "-"}`,
      );
      return false;
    }
    throw error;
  }
}

/**
 * Consulta un pago en Mercado Pago y, si está aprobado, acredita la cuota.
 * Es idempotente: se puede llamar varias veces (webhook, retorno del checkout,
 * conciliación manual) y el pago se acredita una sola vez.
 */
async function processMercadoPagoPayment(paymentId) {
  if (!paymentId || !/^\d+$/.test(String(paymentId))) {
    return { processed: false, reason: "invalid_id" };
  }

  if (await paymentRepository.isMercadoPagoPaymentProcessed(paymentId)) {
    return { processed: true, alreadyProcessed: true };
  }
  const known = await chargeService.findByMercadoPagoId(paymentId);
  if (known) {
    return {
      processed: true,
      alreadyProcessed: true,
      chargeId: known.id,
      kind: known.kind,
    };
  }

  const payment = await paymentClient.get({ id: String(paymentId) });
  if (!payment) return { processed: false, reason: "not_found" };

  if (payment.status !== "approved") {
    return { processed: false, status: payment.status };
  }

  if (payment.currency_id && payment.currency_id !== "ARS") {
    console.error(
      `[MP] Pago ${paymentId} en moneda inesperada ${payment.currency_id}`,
    );
    return { processed: false, reason: "currency" };
  }

  // Cobros genéricos (pileta, colonia, ...).
  const chargeRef = chargeService.parseExternalReference(
    payment.external_reference,
  );
  if (chargeRef) {
    const result = await chargeService.markPaid(chargeRef.chargeId, {
      source: "mercadopago",
      mpPaymentId: String(paymentId),
      amountPaid: Number(payment.transaction_amount) || 0,
    });
    if (result.duplicate) return { processed: true, alreadyProcessed: true };
    if (!result.alreadyPaid) {
      console.log(
        `[MP] Pago ${paymentId} acreditado al cobro ${chargeRef.chargeId} (${result.charge.kind}).`,
      );
    }
    return {
      processed: true,
      alreadyProcessed: Boolean(result.alreadyPaid),
      chargeId: chargeRef.chargeId,
      kind: result.charge.kind,
    };
  }

  const ref = parseExternalReference(payment.external_reference);
  if (!ref) {
    // Pago aprobado que no corresponde a una cuota ni a un cobro del sistema
    // (p. ej. otro cobro de la misma cuenta): no se toca nada.
    return { processed: false, reason: "not_member_fee" };
  }

  const member = await memberRepository.findById(ref.memberId);
  if (!member) {
    console.error(
      `[MP] Pago ${paymentId} aprobado para socio inexistente ${ref.memberId}`,
    );
    return { processed: false, reason: "member_not_found" };
  }

  const amount = Number(payment.transaction_amount) || 0;
  const expectedAmount = monthlyFeeFor(member) * ref.months;
  const mismatch = expectedAmount > 0 && Math.abs(amount - expectedAmount) > 1;

  const result = await paymentRepository.creditMemberMonths({
    memberId: ref.memberId,
    months: ref.months,
    amount,
    expectedAmount,
    source: "mercadopago",
    externalId: String(paymentId),
    paymentMethod: payment.payment_type_id || payment.payment_method_id || null,
    notes: mismatch
      ? `Importe distinto al esperado ($${expectedAmount}): revisar`
      : null,
  });

  if (result.alreadyProcessed) {
    return { processed: true, alreadyProcessed: true };
  }

  if (mismatch) {
    console.warn(
      `[MP] Pago ${paymentId}: importe $${amount} distinto al esperado $${expectedAmount} (socio ${ref.memberId}).`,
    );
  }
  console.log(
    `[MP] Pago ${paymentId} acreditado al socio ${ref.memberId} (+${ref.months} mes/es, vence ${result.paidUntil}).`,
  );

  return {
    processed: true,
    memberId: ref.memberId,
    months: ref.months,
    paidUntil: result.paidUntil,
  };
}

module.exports = {
  buildExternalReference,
  parseExternalReference,
  isMercadoPagoConfigured,
  verifyWebhookSignature,
  processMercadoPagoPayment,
};
