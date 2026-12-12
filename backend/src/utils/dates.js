// Utilidades de fechas "de calendario" (YYYY-MM-DD) en hora argentina.
// Evitan los corrimientos de un día que produce mezclar Date en UTC con
// columnas DATE de MySQL, y el desborde de meses (31/01 + 1 mes = 03/03).

const CLUB_TIMEZONE = "America/Argentina/Buenos_Aires";

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})/;

function pad(n) {
  return String(n).padStart(2, "0");
}

// Fecha de hoy en Argentina, como "YYYY-MM-DD".
function todayAR(now = new Date()) {
  return now.toLocaleDateString("en-CA", { timeZone: CLUB_TIMEZONE });
}

// Convierte lo que devuelve mysql2 para una columna DATE (Date construido en
// hora local del servidor) o un string ISO a "YYYY-MM-DD". Devuelve null si
// no hay una fecha válida.
function toDateStr(value) {
  if (!value) return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
  }
  const match = DATE_RE.exec(String(value));
  return match ? `${match[1]}-${match[2]}-${match[3]}` : null;
}

function daysInMonth(year, month1to12) {
  return new Date(Date.UTC(year, month1to12, 0)).getUTCDate();
}

// Suma meses a una fecha "YYYY-MM-DD" recortando al último día del mes
// (31/01 + 1 mes = 28 o 29/02, nunca 03/03).
function addMonths(dateStr, months) {
  const match = DATE_RE.exec(dateStr);
  if (!match) throw new Error(`Fecha inválida: ${dateStr}`);
  const n = Number(months);
  if (!Number.isInteger(n))
    throw new Error(`Cantidad de meses inválida: ${months}`);

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const totalMonths = year * 12 + (month - 1) + n;
  const newYear = Math.floor(totalMonths / 12);
  const newMonth = (totalMonths % 12) + 1;
  const newDay = Math.min(day, daysInMonth(newYear, newMonth));

  return `${newYear}-${pad(newMonth)}-${pad(newDay)}`;
}

// Nueva fecha de vencimiento al abonar `months` meses: si la cuota sigue
// vigente se extiende desde el vencimiento actual; si venció (o nunca se
// pagó) se cuenta desde hoy.
function extendPaidUntil(currentPaidUntil, months, today = todayAR()) {
  const current = toDateStr(currentPaidUntil);
  const base = current && current >= today ? current : today;
  return addMonths(base, months);
}

module.exports = {
  CLUB_TIMEZONE,
  todayAR,
  toDateStr,
  addMonths,
  extendPaidUntil,
};
