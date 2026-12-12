// Turnero: disponibilidad por cancha, reserva online desde la web (con seña
// opcional por Mercado Pago) y turnos fijos semanales desde el panel.
const crypto = require("node:crypto");
const pool = require("../config/db.js");
const settings = require("./settings.service.js");
const booking = require("./booking.service.js");
const chargeService = require("./charge.service.js");
const { todayAR, toDateStr } = require("../utils/dates.js");
const { findMembershipByDni, cleanDni } = require("../utils/membership.js");

const httpError = booking.httpError;

const SPORTS = {
  futbol_5: { label: "Fútbol 5", role: "futbol" },
  tenis: { label: "Tenis", role: "tenis" },
  padel: { label: "Pádel", role: "padel" },
  pelota_paleta: { label: "Pelota Paleta", role: "pelota_paleta" },
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function toMinutes(hhmm) {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

function fromMinutes(total) {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function addDays(dateStr, days) {
  const d = new Date(`${dateStr}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// Minutos transcurridos del día en Argentina.
function nowMinutesAR(now = new Date()) {
  const [h, m] = now
    .toLocaleTimeString("en-GB", {
      timeZone: "America/Argentina/Buenos_Aires",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    })
    .split(":")
    .map(Number);
  return (h % 24) * 60 + m;
}

function assertSport(sport) {
  if (!SPORTS[sport]) throw httpError(400, "Disciplina inválida");
}

// Grilla de horarios de una disciplina según la configuración.
function slotTimes(sportConfig) {
  const slots = [];
  const open = toMinutes(sportConfig.apertura);
  const close = toMinutes(sportConfig.cierre);
  for (
    let t = open;
    t + sportConfig.duracion <= close;
    t += sportConfig.duracion
  ) {
    slots.push({
      start: fromMinutes(t),
      end: fromMinutes(t + sportConfig.duracion),
    });
  }
  return slots;
}

// La seña solo se cobra si hay Mercado Pago configurado; si no, el turno se
// confirma y se paga entero en el club.
function effectiveDepositPercent(config) {
  return process.env.MERCADO_PAGO_ACCESS_TOKEN
    ? Number(config.sena_porcentaje) || 0
    : 0;
}

function priceFor(facility, minutes, isMember) {
  const hourly = Number(facility.default_price) || 0;
  const base = Math.round((hourly * minutes) / 60);
  const discount = isMember ? Number(facility.member_discount_percent) || 0 : 0;
  return Math.round(base * (1 - discount / 100));
}

async function getFacilities(sport, conn = pool) {
  const [rows] = await conn.query(
    `SELECT idfacilities, name, sport_type, default_price, member_discount_percent, is_active
     FROM facilities WHERE sport_type = ? AND is_active = 1 ORDER BY name`,
    [sport],
  );
  return rows;
}

async function getReservations(sport, date) {
  const [rows] = await pool.query(
    `SELECT r.*, f.name AS facility_name
     FROM reservations r JOIN facilities f ON f.idfacilities = r.facility_id
     WHERE f.sport_type = ? AND r.reservation_date = ? AND r.status != 'cancelada'
     ORDER BY r.start_time`,
    [sport, date],
  );
  return rows.map((r) => ({
    ...r,
    start_time: booking.normalizeTime(r.start_time),
    end_time: booking.normalizeTime(r.end_time),
  }));
}

function overlaps(r, start, end) {
  return r.start_time < end && r.end_time > start;
}

/**
 * Disponibilidad pública: canchas con tarifa cargada y sus horarios libres.
 * No expone datos de quién reservó.
 */
async function availability(sport, date) {
  assertSport(sport);
  if (!DATE_RE.test(String(date))) throw httpError(400, "Fecha inválida");
  const config = await settings.get("turnos");
  const sportConfig = config.deportes[sport];
  const today = todayAR();
  const lastDay = addDays(today, config.anticipacion_dias);

  const facilities = (await getFacilities(sport)).filter(
    (f) => Number(f.default_price) > 0,
  );
  const reservations = await getReservations(sport, date);
  const minStart =
    date === today ? nowMinutesAR() + config.anticipacion_minima_minutos : -1;
  const bookable =
    config.reserva_online &&
    sportConfig.online &&
    date >= today &&
    date <= lastDay;

  return {
    sport,
    date,
    onlineEnabled: Boolean(config.reserva_online && sportConfig.online),
    depositPercent: effectiveDepositPercent(config),
    cancellationHours: config.cancelacion_horas,
    maxDate: lastDay,
    duration: sportConfig.duracion,
    facilities: facilities.map((f) => ({
      id: f.idfacilities,
      name: f.name,
      price: priceFor(f, sportConfig.duracion, false),
      memberPrice: priceFor(f, sportConfig.duracion, true),
      slots: slotTimes(sportConfig).map((slot) => ({
        ...slot,
        available:
          bookable &&
          toMinutes(slot.start) >= minStart &&
          !reservations.some(
            (r) =>
              r.facility_id === f.idfacilities &&
              overlaps(r, slot.start, slot.end),
          ),
      })),
    })),
  };
}

async function quote({ facilityId, dni }) {
  const [rows] = await pool.query(
    "SELECT * FROM facilities WHERE idfacilities = ? AND is_active = 1",
    [facilityId],
  );
  const facility = rows[0];
  if (!facility || !SPORTS[facility.sport_type]) {
    throw httpError(404, "Cancha inexistente");
  }
  const config = await settings.get("turnos");
  const sportConfig = config.deportes[facility.sport_type];
  const membership = dni ? await findMembershipByDni(dni) : null;
  const isMember = Boolean(membership?.upToDate);
  const price = priceFor(facility, sportConfig.duracion, isMember);
  const deposit = Math.round((price * effectiveDepositPercent(config)) / 100);
  return {
    facility,
    sportConfig,
    config,
    isMember,
    memberId: membership?.member?.idmembers ?? null,
    memberWithDebt: Boolean(membership && !membership.upToDate),
    price,
    deposit,
  };
}

/**
 * Reserva desde la web. Sin seña queda confirmada (se paga en el club). Con
 * seña queda "pendiente de pago" y bloquea el horario solo unos minutos:
 * si no se paga, se libera sola.
 */
async function bookOnline(input) {
  const date = String(input.date);
  const start = booking.normalizeTime(input.start);
  if (!DATE_RE.test(date) || !start)
    throw httpError(400, "Fecha u horario inválido");

  const q = await quote({ facilityId: input.facilityId, dni: input.dni });
  const { facility, sportConfig, config } = q;

  if (!config.reserva_online || !sportConfig.online) {
    throw httpError(
      403,
      "La reserva online no está habilitada para esta disciplina.",
    );
  }
  if (Number(facility.default_price) <= 0) {
    throw httpError(
      400,
      "Esta cancha no tiene tarifa publicada. Consultá en el club.",
    );
  }
  const today = todayAR();
  if (date < today || date > addDays(today, config.anticipacion_dias)) {
    throw httpError(
      400,
      `Se puede reservar con hasta ${config.anticipacion_dias} días de anticipación.`,
    );
  }
  const slot = slotTimes(sportConfig).find((s) => s.start === start);
  if (!slot)
    throw httpError(400, "Ese horario no está en la grilla de turnos.");
  if (
    date === today &&
    toMinutes(start) < nowMinutesAR() + config.anticipacion_minima_minutos
  ) {
    throw httpError(400, "Ese turno ya no se puede reservar online.");
  }

  const dni = cleanDni(input.dni);
  const withDeposit = q.deposit > 0;

  const conn = await pool.getConnection();
  let reservationId;
  let chargeId = null;
  try {
    await conn.beginTransaction();
    reservationId = await booking.createReservation({
      sportType: facility.sport_type,
      conn,
      allowAnonymous: true,
      status: withDeposit ? "pendiente_pago" : "confirmada",
      conflictMessage: "Ese horario se acaba de ocupar. Elegí otro.",
      data: {
        facility_id: facility.idfacilities,
        member_id: q.memberId,
        client_name: input.fullName.trim(),
        client_phone: input.phone.trim(),
        reservation_date: date,
        start_time: slot.start,
        end_time: slot.end,
        final_price: q.price,
        payment_method: "pendiente",
        notes: `Reserva online${q.isMember ? " (socio)" : ""}`,
      },
      extra: {
        client_dni: dni,
        source: "online",
        deposit_amount: withDeposit ? q.deposit : null,
      },
    });

    if (withDeposit) {
      chargeId = await chargeService.createCharge(conn, {
        kind: "reservation_deposit",
        referenceId: reservationId,
        description: `Seña ${facility.name} ${date.split("-").reverse().join("/")} ${slot.start}`,
        amount: q.deposit,
        payerName: input.fullName.trim(),
        payerDni: dni,
        payerPhone: input.phone.trim(),
        payerEmail: input.email || null,
        expiresMinutes: config.minutos_para_pagar_sena,
      });
      await conn.query(
        "UPDATE reservations SET charge_id = ? WHERE idreservations = ?",
        [chargeId, reservationId],
      );
    }
    await conn.commit();
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }

  let checkoutUrl = null;
  if (chargeId) {
    const charge = await chargeService.findById(chargeId);
    try {
      checkoutUrl = await chargeService.createCheckout(charge, "/turnos", {
        expiresMinutes: config.minutos_para_pagar_sena,
      });
    } catch (error) {
      // Sin link de pago no se puede retener el turno: se libera.
      await pool.query(
        "UPDATE reservations SET status = 'cancelada' WHERE idreservations = ? AND status = 'pendiente_pago'",
        [reservationId],
      );
      await pool.query("UPDATE charges SET status = 'cancelado' WHERE id = ?", [
        chargeId,
      ]);
      throw error;
    }
  }

  return {
    reservationId,
    status: withDeposit ? "pendiente_pago" : "confirmada",
    facility: facility.name,
    date,
    start: slot.start,
    end: slot.end,
    price: q.price,
    deposit: withDeposit ? q.deposit : 0,
    isMember: q.isMember,
    checkoutUrl,
  };
}

chargeService.registerPaidHandler(
  "reservation_deposit",
  async (conn, charge) => {
    const [rows] = await conn.query(
      "SELECT * FROM reservations WHERE idreservations = ? FOR UPDATE",
      [charge.reference_id],
    );
    const r = rows[0];
    if (!r) return;

    // Seña pagada después de vencer: se reconfirma solo si nadie tomó el horario.
    if (r.status === "cancelada") {
      const [taken] = await conn.query(
        `SELECT start_time, end_time FROM reservations
       WHERE facility_id = ? AND reservation_date = ? AND status != 'cancelada'
         AND idreservations != ?`,
        [r.facility_id, r.reservation_date, r.idreservations],
      );
      const start = booking.normalizeTime(r.start_time);
      const end = booking.normalizeTime(r.end_time);
      const busy = taken.some((t) =>
        overlaps(
          {
            start_time: booking.normalizeTime(t.start_time),
            end_time: booking.normalizeTime(t.end_time),
          },
          start,
          end,
        ),
      );
      if (busy) {
        await conn.query(
          `UPDATE reservations SET notes = ? WHERE idreservations = ?`,
          [
            `${r.notes || ""} · SEÑA PAGADA TARDE: el horario ya estaba ocupado. Devolver o reprogramar.`.slice(
              0,
              255,
            ),
            r.idreservations,
          ],
        );
        await conn.query(
          "UPDATE charges SET notes = 'Seña pagada tarde: horario ocupado, devolver o reprogramar' WHERE id = ?",
          [charge.id],
        );
        return;
      }
    }

    if (r.status === "pendiente_pago" || r.status === "cancelada") {
      await conn.query(
        `UPDATE reservations
       SET status = 'confirmada', payment_method = 'mercadopago', notes = ?
       WHERE idreservations = ?`,
        [
          `${r.notes || ""} · Seña pagada $${Number(charge.amount)}`.slice(
            0,
            255,
          ),
          r.idreservations,
        ],
      );
    }
  },
);

chargeService.registerExpiredHandler("reservation_deposit", async (charge) => {
  await pool.query(
    "UPDATE reservations SET status = 'cancelada' WHERE idreservations = ? AND status = 'pendiente_pago'",
    [charge.reference_id],
  );
});

chargeService.registerSummaryHandler("reservation_deposit", async (charge) => {
  const [rows] = await pool.query(
    `SELECT r.reservation_date, r.start_time, r.end_time, r.status, r.final_price,
            r.deposit_amount, f.name
     FROM reservations r JOIN facilities f ON f.idfacilities = r.facility_id
     WHERE r.idreservations = ?`,
    [charge.reference_id],
  );
  const r = rows[0];
  return r
    ? {
        booking: {
          facility: r.name,
          date: toDateStr(r.reservation_date),
          start: booking.normalizeTime(r.start_time),
          end: booking.normalizeTime(r.end_time),
          status: r.status,
          price: Number(r.final_price),
          deposit: Number(r.deposit_amount || 0),
        },
      }
    : {};
});

// ---------- Panel ----------

function canManage(user, sport) {
  const { STAFF_ROLES } = require("../middlewares/role.middleware.js");
  return Boolean(
    user &&
    (STAFF_ROLES.includes(user.role) || SPORTS[sport]?.role === user.role),
  );
}

async function adminDay(sport, date) {
  assertSport(sport);
  if (!DATE_RE.test(String(date))) throw httpError(400, "Fecha inválida");
  const config = await settings.get("turnos");
  const facilities = await getFacilities(sport);
  const reservations = await getReservations(sport, date);
  return {
    sport,
    date,
    slots: slotTimes(config.deportes[sport]),
    duration: config.deportes[sport].duracion,
    facilities: facilities.map((f) => ({
      id: f.idfacilities,
      name: f.name,
      price: priceFor(f, config.deportes[sport].duracion, false),
      memberPrice: priceFor(f, config.deportes[sport].duracion, true),
      hourlyPrice: Number(f.default_price),
      memberDiscount: Number(f.member_discount_percent) || 0,
    })),
    reservations: reservations.map((r) => ({
      id: r.idreservations,
      facilityId: r.facility_id,
      start: r.start_time,
      end: r.end_time,
      clientName: r.client_name,
      clientPhone: r.client_phone,
      clientDni: r.client_dni || null,
      price: Number(r.final_price),
      deposit: r.deposit_amount != null ? Number(r.deposit_amount) : null,
      paymentMethod: r.payment_method,
      status: r.status,
      type: r.reservation_type,
      source: r.source || "panel",
      seriesId: r.series_id || null,
      notes: r.notes,
      isMember: Boolean(r.member_id),
    })),
  };
}

/**
 * Reserva desde el panel, opcionalmente repetida cada semana (turno fijo).
 * Las semanas en que el horario ya está ocupado se informan y se saltean.
 */
async function adminCreate(input, user) {
  const [rows] = await pool.query(
    "SELECT sport_type FROM facilities WHERE idfacilities = ?",
    [input.facilityId],
  );
  const sport = rows[0]?.sport_type;
  if (!sport || !SPORTS[sport]) throw httpError(404, "Cancha inexistente");
  if (!canManage(user, sport))
    throw httpError(403, "No tenés permisos para esta disciplina");

  const weeks = Math.min(Math.max(Number(input.weeks) || 1, 1), 26);
  const seriesId = weeks > 1 ? crypto.randomUUID() : null;
  const membership = input.dni ? await findMembershipByDni(input.dni) : null;

  const created = [];
  const skipped = [];
  for (let i = 0; i < weeks; i++) {
    const date = addDays(input.date, i * 7);
    try {
      const id = await booking.createReservation({
        sportType: sport,
        userId: user.userId,
        reservationType:
          weeks > 1 ? "fijo_semanal" : input.reservationType || "casual",
        conflictMessage: "Ocupado",
        data: {
          facility_id: input.facilityId,
          member_id: membership?.member?.idmembers ?? null,
          client_name: input.clientName,
          client_phone: input.clientPhone,
          reservation_date: date,
          start_time: input.start,
          end_time: input.end,
          final_price: input.price,
          payment_method: input.paymentMethod || "pendiente",
          notes: input.notes,
        },
        extra: {
          client_dni: cleanDni(input.dni) || null,
          source: "panel",
          series_id: seriesId,
        },
      });
      created.push({ id, date });
    } catch (error) {
      if (error.statusCode === 409) skipped.push(date);
      else throw error;
    }
  }
  if (!created.length)
    throw httpError(
      409,
      "El horario ya está ocupado en todas las fechas elegidas.",
    );
  return { seriesId, created, skipped };
}

async function adminUpdateStatus(
  id,
  status,
  user,
  { cancelSeries = false } = {},
) {
  const [rows] = await pool.query(
    `SELECT r.idreservations, r.series_id, r.reservation_date, f.sport_type
     FROM reservations r JOIN facilities f ON f.idfacilities = r.facility_id
     WHERE r.idreservations = ?`,
    [id],
  );
  const r = rows[0];
  if (!r || !SPORTS[r.sport_type])
    throw httpError(404, "Reserva no encontrada");
  if (!canManage(user, r.sport_type))
    throw httpError(403, "No tenés permisos para esta disciplina");

  if (cancelSeries && status === "cancelada" && r.series_id) {
    const [result] = await pool.query(
      `UPDATE reservations SET status = 'cancelada'
       WHERE series_id = ? AND reservation_date >= ? AND status != 'cancelada'`,
      [r.series_id, toDateStr(r.reservation_date)],
    );
    return { updated: result.affectedRows };
  }
  await booking.updateReservationStatus({
    id,
    status,
    sportType: r.sport_type,
  });
  return { updated: 1 };
}

async function adminSetPayment(id, paymentMethod, user) {
  const [rows] = await pool.query(
    `SELECT f.sport_type FROM reservations r JOIN facilities f ON f.idfacilities = r.facility_id
     WHERE r.idreservations = ?`,
    [id],
  );
  const sport = rows[0]?.sport_type;
  if (!sport) throw httpError(404, "Reserva no encontrada");
  if (!canManage(user, sport))
    throw httpError(403, "No tenés permisos para esta disciplina");
  await pool.query(
    "UPDATE reservations SET payment_method = ? WHERE idreservations = ?",
    [paymentMethod, id],
  );
}

module.exports = {
  SPORTS,
  slotTimes,
  priceFor,
  nowMinutesAR,
  availability,
  quote,
  bookOnline,
  adminDay,
  adminCreate,
  adminUpdateStatus,
  adminSetPayment,
  canManage,
};
