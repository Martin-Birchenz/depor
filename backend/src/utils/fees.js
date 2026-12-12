// Cálculo único de la cuota social. Antes estaba copiado en tres archivos
// (pagos, cron y comunicaciones) con pequeñas diferencias.

const ALLOWED_PAYMENT_MONTHS = [1, 3, 6, 12, 24];

function getBaseMonthlyFee() {
  const value = Number(process.env.VALOR_CUOTA_SOCIO);
  return Number.isFinite(value) && value > 0 ? value : 5000;
}

function parseJsonArray(value) {
  if (Array.isArray(value)) return value;
  if (typeof value === "string" && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

// Solo cuenta integrantes cargados de verdad (con nombre). Antes una fila
// vacía del formulario sumaba una cuota más al grupo familiar.
function countFamilyMembers(member) {
  return parseJsonArray(member?.family_members).filter(
    (fm) => fm && typeof fm.fullName === "string" && fm.fullName.trim() !== "",
  ).length;
}

function membersInPlan(member) {
  if (!member) return 1;
  return member.category === "familiar" ? 1 + countFamilyMembers(member) : 1;
}

function monthlyFeeFor(member) {
  if (!member || member.category === "honorario") return 0;
  return getBaseMonthlyFee() * membersInPlan(member);
}

function normalizePaymentMonths(value) {
  const n = Number(value);
  return ALLOWED_PAYMENT_MONTHS.includes(n) ? n : null;
}

module.exports = {
  ALLOWED_PAYMENT_MONTHS,
  getBaseMonthlyFee,
  countFamilyMembers,
  membersInPlan,
  monthlyFeeFor,
  normalizePaymentMonths,
};
