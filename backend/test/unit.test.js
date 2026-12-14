const test = require("node:test");
const assert = require("node:assert/strict");

const {
  addMonths,
  extendPaidUntil,
  toDateStr,
  todayAR,
} = require("../src/utils/dates.js");
const {
  monthlyFeeFor,
  membersInPlan,
  normalizePaymentMonths,
} = require("../src/utils/fees.js");
const {
  parseExternalReference,
  buildExternalReference,
} = require("../src/services/payment.service.js");
const {
  maskDni,
  isMemberUpToDate,
} = require("../src/controllers/payment.controller.js");
const { normalizeTime } = require("../src/services/booking.service.js");

test("addMonths recorta al último día del mes", () => {
  assert.equal(addMonths("2027-01-31", 1), "2027-02-28");
  assert.equal(addMonths("2028-01-31", 1), "2028-02-29");
  assert.equal(addMonths("2026-12-15", 1), "2027-01-15");
  assert.equal(addMonths("2026-11-30", 3), "2027-02-28");
  assert.equal(addMonths("2026-05-10", 24), "2028-05-10");
});

test("extendPaidUntil extiende desde el vencimiento vigente o desde hoy", () => {
  assert.equal(extendPaidUntil("2026-12-31", 1, "2026-12-12"), "2027-01-31");
  assert.equal(extendPaidUntil("2026-10-01", 1, "2026-12-12"), "2027-01-12");
  assert.equal(extendPaidUntil(null, 3, "2026-12-12"), "2027-03-12");
  assert.equal(extendPaidUntil("2026-12-12", 1, "2026-12-12"), "2027-01-12");
});

test("toDateStr acepta Date local y strings ISO", () => {
  assert.equal(toDateStr(new Date(2026, 11, 31)), "2026-12-31");
  assert.equal(toDateStr("2026-12-31T00:00:00.000Z"), "2026-12-31");
  assert.equal(toDateStr(""), null);
  assert.match(todayAR(), /^\d{4}-\d{2}-\d{2}$/);
});

test("cuota: honorario 0, familiar cuenta solo integrantes con nombre", () => {
  process.env.VALOR_CUOTA_SOCIO = "1000";
  assert.equal(monthlyFeeFor({ category: "honorario" }), 0);
  assert.equal(monthlyFeeFor({ category: "general" }), 1000);
  const family = {
    category: "familiar",
    family_members: JSON.stringify([
      { fullName: "Hijo Uno" },
      { fullName: "  " },
      { fullName: "" },
    ]),
  };
  assert.equal(membersInPlan(family), 2);
  assert.equal(monthlyFeeFor(family), 2000);
  assert.equal(
    monthlyFeeFor({ category: "familiar", family_members: "no-json" }),
    1000,
  );
});

test("meses permitidos para pagar online", () => {
  assert.equal(normalizePaymentMonths(3), 3);
  assert.equal(normalizePaymentMonths("12"), 12);
  assert.equal(normalizePaymentMonths(2.5), null);
  assert.equal(normalizePaymentMonths(1000), null);
  assert.equal(normalizePaymentMonths(0), null);
});

test("external_reference: ida y vuelta y rechazo de valores raros", () => {
  assert.deepEqual(parseExternalReference(buildExternalReference(42, 6)), {
    memberId: 42,
    months: 6,
  });
  assert.deepEqual(parseExternalReference("member_fee:7"), {
    memberId: 7,
    months: 1,
  });
  assert.equal(parseExternalReference("member_fee:7:999"), null);
  assert.equal(parseExternalReference("member_fee:abc:1"), null);
  assert.equal(parseExternalReference("otra_cosa:1:1"), null);
  assert.equal(parseExternalReference(null), null);
});

test("datos enmascarados en la consulta pública", () => {
  assert.equal(maskDni("43632088"), "•••088");
  assert.equal(maskDni("43.295.316"), "•••316");
  assert.equal(maskDni(""), "•••");
});

test("estado al día", () => {
  const today = "2026-12-12";
  assert.equal(
    isMemberUpToDate({ category: "honorario", status: "debtor" }, today),
    true,
  );
  assert.equal(
    isMemberUpToDate(
      { category: "general", status: "active", paid_until: "2026-12-31" },
      today,
    ),
    true,
  );
  assert.equal(
    isMemberUpToDate(
      { category: "general", status: "active", paid_until: "2026-12-01" },
      today,
    ),
    false,
  );
  assert.equal(
    isMemberUpToDate(
      { category: "general", status: "debtor", paid_until: "2027-01-01" },
      today,
    ),
    false,
  );
});

test("normalizeTime", () => {
  assert.equal(normalizeTime("9:00"), "09:00");
  assert.equal(normalizeTime("18:30:00"), "18:30");
  assert.equal(normalizeTime("25:00"), null);
  assert.equal(normalizeTime("abc"), null);
});

test("colonia: edad al inicio de la colonia", () => {
  const { ageAt } = require("../src/services/campRegistration.service.js");
  assert.equal(ageAt("2018-05-10", "2027-01-05"), 8);
  assert.equal(ageAt("2018-01-05", "2027-01-05"), 9);
  assert.equal(ageAt("06/01/2018", "2027-01-05"), 8);
  assert.equal(ageAt("cualquier cosa", "2027-01-05"), null);
});

test("pileta: vigencia de abonos", () => {
  const {
    computeValidity,
    generateCode,
  } = require("../src/services/pool.service.js");
  const season = {
    temporada_inicio: "2027-01-02",
    temporada_fin: "2027-03-15",
  };
  // Comprado antes de la temporada: arranca el primer día.
  assert.deepEqual(
    computeValidity({ dias_validez: 30 }, season, "2026-12-12"),
    {
      validFrom: "2027-01-02",
      validUntil: "2027-01-31",
    },
  );
  // Mensual que pasaría el fin de temporada: se recorta.
  assert.deepEqual(
    computeValidity({ dias_validez: 30 }, season, "2027-03-01"),
    {
      validFrom: "2027-03-01",
      validUntil: "2027-03-15",
    },
  );
  // Sin días (temporada, pack): hasta fin de temporada.
  assert.equal(
    computeValidity({ dias_validez: null }, season, "2027-02-01").validUntil,
    "2027-03-15",
  );
  assert.match(generateCode(), /^[2-9A-HJKMNP-Z]{8}$/);
});

test("turnero: grilla de horarios y precio por duración con descuento de socio", () => {
  const {
    slotTimes,
    priceFor,
  } = require("../src/services/courtBooking.service.js");
  const padel = slotTimes({ duracion: 90, apertura: "09:00", cierre: "24:00" });
  assert.equal(padel[0].start, "09:00");
  assert.equal(padel[0].end, "10:30");
  assert.equal(padel.at(-1).end, "24:00");
  assert.equal(padel.length, 10);
  const tenis = slotTimes({ duracion: 60, apertura: "08:00", cierre: "22:00" });
  assert.equal(tenis.length, 14);
  const facility = { default_price: 12000, member_discount_percent: 35 };
  assert.equal(priceFor(facility, 90, false), 18000);
  assert.equal(priceFor(facility, 90, true), 11700);
});

test("fútbol: el estado del pase define si el jugador está habilitado", () => {
  const { computePassStatus } = require("../src/services/football.service.js");
  const hoy = "2026-12-14";
  const t = (type, extra = {}) => ({
    type,
    status: "aprobado",
    start_date: null,
    end_date: null,
    other_club: "Otro",
    ...extra,
  });

  assert.equal(computePassStatus([], hoy).code, "sin_pase");
  assert.equal(
    computePassStatus([t("fichaje", { status: "en_tramite" })], hoy).code,
    "en_tramite",
  );
  assert.equal(computePassStatus([t("fichaje")], hoy).available, true);
  // Préstamo desde otro club: habilitado mientras esté vigente.
  const vigente = computePassStatus(
    [t("prestamo_entrante", { end_date: "2027-06-30" })],
    hoy,
  );
  assert.equal(vigente.available, true);
  assert.equal(vigente.until, "2027-06-30");
  assert.equal(
    computePassStatus([t("prestamo_entrante", { end_date: "2026-11-30" })], hoy)
      .code,
    "vencido",
  );
  // Fichado pero prestado a otro club: no disponible hasta que vuelva.
  const prestado = [
    t("fichaje"),
    t("prestamo_saliente", { end_date: "2027-01-31" }),
  ];
  assert.equal(computePassStatus(prestado, hoy).code, "prestado");
  assert.equal(computePassStatus(prestado, "2027-02-01").code, "habilitado");
  // Préstamo saliente que todavía no empezó no lo saca del plantel.
  assert.equal(
    computePassStatus(
      [t("fichaje"), t("prestamo_saliente", { start_date: "2027-01-10" })],
      hoy,
    ).code,
    "habilitado",
  );
  // Baja aprobada: se fue del club.
  assert.equal(computePassStatus([t("fichaje"), t("baja")], hoy).code, "baja");
  // Pases rechazados no cuentan.
  assert.equal(
    computePassStatus([t("fichaje", { status: "rechazado" })], hoy).code,
    "sin_pase",
  );
});
