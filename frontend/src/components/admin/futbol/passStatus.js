// Estado del pase de un jugador (lo calcula el backend) y cómo mostrarlo.
export const PASS_BADGES = {
  habilitado: { cls: "bg-success", short: "Habilitado" },
  en_tramite: { cls: "bg-warning text-dark", short: "Pase en trámite" },
  prestado: { cls: "bg-info text-dark", short: "Prestado" },
  vencido: { cls: "bg-danger", short: "Préstamo vencido" },
  baja: { cls: "bg-secondary", short: "Baja" },
  sin_pase: { cls: "bg-light text-dark border", short: "Sin pase" },
};

export const passBadge = (status) =>
  PASS_BADGES[status?.code] || PASS_BADGES.sin_pase;

export const TRANSFER_TYPES = {
  fichaje: "Fichaje",
  prestamo_entrante: "Préstamo desde otro club",
  prestamo_saliente: "Préstamo a otro club",
  baja: "Baja / pase a otro club",
};

export const TRANSFER_STATUS = {
  en_tramite: { label: "En trámite", cls: "bg-warning text-dark" },
  aprobado: { label: "Aprobado", cls: "bg-success" },
  rechazado: { label: "Rechazado", cls: "bg-danger" },
  finalizado: { label: "Finalizado", cls: "bg-secondary" },
};

export const divisionLabel = (d) =>
  d === "sub23" ? "Sub-23" : d === "primera" ? "Primera" : "Todas";

export const fmtDate = (d) =>
  d ? String(d).slice(0, 10).split("-").reverse().join("/") : "-";
