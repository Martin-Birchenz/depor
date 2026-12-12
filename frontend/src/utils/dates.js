// Fechas "de calendario" en hora argentina (sin corrimientos por UTC).
export const todayAR = () =>
  new Date().toLocaleDateString("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
  });

export const addDays = (dateStr, n) => {
  const d = new Date(`${dateStr}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

const WEEKDAYS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

export const weekdayShort = (dateStr) =>
  WEEKDAYS[new Date(`${dateStr}T12:00:00Z`).getUTCDay()];

export const formatDateAR = (dateStr) =>
  dateStr ? String(dateStr).slice(0, 10).split("-").reverse().join("/") : "";

export const money = (n) => `$${Number(n || 0).toLocaleString("es-AR")}`;
