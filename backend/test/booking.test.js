// Integración del turnero (reserva online y grilla del panel).
// Ejecutar con: RUN_DB_TESTS=1 node --test test/booking.test.js
// SOLO contra una base de PRUEBA (ver README).
require("dotenv").config({ quiet: true });
const test = require("node:test");
const assert = require("node:assert/strict");

const enabled = process.env.RUN_DB_TESTS === "1";
const opts = { skip: !enabled && "RUN_DB_TESTS no está activado" };

let server;
let base;
let pool;
let settings;
let originalTurnos;
let tokens = {};

const TENIS = 2; // Cancha 1 Tenis (10.000/h, 35% socio)
const PADEL = 4;

async function api(method, path, { token, body } = {}) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* sin cuerpo */
  }
  return { status: res.status, data };
}

async function login(email) {
  const { data } = await api("POST", "/auth/login", {
    body: { email, password: process.env.TEST_USER_PASSWORD || "Test1234!" },
  });
  return data?.data?.token;
}

const today = new Date().toLocaleDateString("en-CA", {
  timeZone: "America/Argentina/Buenos_Aires",
});
const plusDays = (n) => {
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const DAY = plusDays(3);

async function setTurnos(patch) {
  const current = await settings.get("turnos");
  await settings.update("turnos", { ...current, ...patch });
}

function mockMercadoPago() {
  const mp = require("../src/config/mercadopago.js");
  const created = [];
  const oc = mp.preferenceClient.create;
  const og = mp.paymentClient.get;
  mp.preferenceClient.create = async ({ body }) => {
    created.push(body);
    return { init_point: "https://mp.test/checkout" };
  };
  return {
    created,
    approve(id, ref, amount) {
      mp.paymentClient.get = async () => ({
        id,
        status: "approved",
        currency_id: "ARS",
        transaction_amount: amount,
        external_reference: ref,
      });
    },
    restore() {
      mp.preferenceClient.create = oc;
      mp.paymentClient.get = og;
    },
  };
}

const person = (extra = {}) => ({
  facilityId: TENIS,
  date: DAY,
  start: "08:00",
  dni: "79009999",
  fullName: "Jugador Prueba",
  phone: "3435111111",
  ...extra,
});

async function cleanup() {
  await pool.query(
    "DELETE FROM reservations WHERE client_name LIKE 'TEST %' OR client_name = 'Jugador Prueba' OR client_name = 'Socio Jugador'",
  );
  await pool.query(
    "DELETE FROM charges WHERE kind = 'reservation_deposit' AND payer_dni LIKE '7900%'",
  );
  await pool.query("DELETE FROM members WHERE dni LIKE '7900%'");
}

test.before(async () => {
  if (!enabled) return;
  process.env.MERCADO_PAGO_ACCESS_TOKEN ||= "TEST-token";
  process.env.BOOKING_HOURLY_LIMIT = "500";
  pool = require("../src/config/db.js");
  const { runMigrations } = require("../src/config/migrations.js");
  await runMigrations(pool, () => {});
  settings = require("../src/services/settings.service.js");
  await settings.load();
  originalTurnos = await settings.get("turnos");
  const app = require("../src/app.js");
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  base = `http://127.0.0.1:${server.address().port}/api`;
  await cleanup();
  await pool.query(
    `INSERT INTO members (dni, first_name, last_name, phone, status, category, paid_until)
     VALUES ('79000001', 'Socio', 'Jugador', '3435000000', 'active', 'general', ?)`,
    [plusDays(60)],
  );
  for (const r of ["admin", "tenis", "futbol"])
    tokens[r] = await login(`t-${r}@test.local`);
});

test.after(async () => {
  if (!enabled) return;
  await cleanup();
  await settings.update("turnos", originalTurnos);
  server?.close();
  await pool.end();
});

test("con la reserva online apagada no se puede reservar", opts, async () => {
  await setTurnos({ reserva_online: false });
  const av = await api("GET", `/bookings/availability?sport=tenis&date=${DAY}`);
  assert.equal(av.status, 200);
  assert.equal(av.data.data.onlineEnabled, false);
  assert.ok(
    av.data.data.facilities.every((f) => f.slots.every((s) => !s.available)),
  );
  assert.equal(
    (await api("POST", "/bookings", { body: person() })).status,
    403,
  );
});

test(
  "sin seña: reserva confirmada, horario ocupado y sin duplicados simultáneos",
  opts,
  async () => {
    await setTurnos({ reserva_online: true, sena_porcentaje: 0 });
    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        api("POST", "/bookings", { body: person() }),
      ),
    );
    assert.equal(results.filter((r) => r.status === 201).length, 1);
    assert.equal(results.filter((r) => r.status === 409).length, 4);
    const ok = results.find((r) => r.status === 201).data.data;
    assert.equal(ok.status, "confirmada");
    assert.equal(ok.price, 10000);
    assert.equal(ok.checkoutUrl, null);

    const av = await api(
      "GET",
      `/bookings/availability?sport=tenis&date=${DAY}`,
    );
    const court = av.data.data.facilities.find((f) => f.id === TENIS);
    assert.equal(court.slots.find((s) => s.start === "08:00").available, false);
    assert.equal(court.slots.find((s) => s.start === "09:00").available, true);
    assert.equal(
      JSON.stringify(av.data.data).includes("Jugador Prueba"),
      false,
      "no expone nombres",
    );
  },
);

test(
  "precio de socio por DNI y validaciones de grilla y anticipación",
  opts,
  async () => {
    const socio = await api("POST", "/bookings", {
      body: person({
        start: "09:00",
        dni: "79000001",
        fullName: "Socio Jugador",
      }),
    });
    assert.equal(socio.status, 201);
    assert.equal(socio.data.data.isMember, true);
    assert.equal(socio.data.data.price, 6500);

    assert.equal(
      (await api("POST", "/bookings", { body: person({ start: "09:30" }) }))
        .status,
      400,
    );
    assert.equal(
      (await api("POST", "/bookings", { body: person({ date: plusDays(60) }) }))
        .status,
      400,
    );
    assert.equal(
      (await api("POST", "/bookings", { body: person({ date: plusDays(-1) }) }))
        .status,
      400,
    );
  },
);

test(
  "con seña: pendiente, bloquea el horario, vence y se libera; pago tarde reconfirma",
  opts,
  async () => {
    await setTurnos({ reserva_online: true, sena_porcentaje: 30 });
    const mp = mockMercadoPago();
    try {
      const res = await api("POST", "/bookings", {
        body: person({ start: "10:00" }),
      });
      assert.equal(res.status, 201);
      const b = res.data.data;
      assert.equal(b.status, "pendiente_pago");
      assert.equal(b.deposit, 3000);
      assert.equal(b.checkoutUrl, "https://mp.test/checkout");
      assert.match(mp.created[0].back_urls.success, /\/turnos\?mp=retorno$/);

      // Mientras está pendiente, nadie más puede tomar el horario.
      assert.equal(
        (
          await api("POST", "/bookings", {
            body: person({ start: "10:00", dni: "79009998" }),
          })
        ).status,
        409,
      );

      // Vence sin pagar: se libera.
      const [[charge]] = await pool.query(
        "SELECT id FROM charges WHERE kind = 'reservation_deposit' AND reference_id = ?",
        [b.reservationId],
      );
      await pool.query(
        "UPDATE charges SET expires_at = '2000-01-01 00:00:00' WHERE id = ?",
        [charge.id],
      );
      await require("../src/services/charge.service.js").expirePending();
      const [[r1]] = await pool.query(
        "SELECT status FROM reservations WHERE idreservations = ?",
        [b.reservationId],
      );
      assert.equal(r1.status, "cancelada");

      // Paga tarde y el horario sigue libre: se reconfirma.
      const pid = String(7300000000 + Math.floor(Math.random() * 1e6));
      mp.approve(pid, mp.created[0].external_reference, 3000);
      const back = await api("POST", "/payments/confirm-return", {
        body: { paymentId: pid },
      });
      assert.equal(back.data.charge.booking.status, "confirmada");
    } finally {
      mp.restore();
    }
  },
);

test(
  "seña pagada tarde con el horario ya tomado: no pisa la otra reserva",
  opts,
  async () => {
    const mp = mockMercadoPago();
    try {
      const res = await api("POST", "/bookings", {
        body: person({ start: "11:00" }),
      });
      const b = res.data.data;
      const [[charge]] = await pool.query(
        "SELECT id FROM charges WHERE kind = 'reservation_deposit' AND reference_id = ?",
        [b.reservationId],
      );
      await pool.query(
        "UPDATE charges SET expires_at = '2000-01-01 00:00:00' WHERE id = ?",
        [charge.id],
      );
      await require("../src/services/charge.service.js").expirePending();

      // Otra persona toma el horario liberado (con seña 0 para simplificar).
      await setTurnos({ sena_porcentaje: 0 });
      const other = await api("POST", "/bookings", {
        body: person({ start: "11:00", dni: "79009997" }),
      });
      assert.equal(other.status, 201);

      const pid = String(7400000000 + Math.floor(Math.random() * 1e6));
      mp.approve(pid, mp.created[0].external_reference, 3000);
      await api("POST", `/payments/webhook?type=payment&data.id=${pid}`);
      const [[late]] = await pool.query(
        "SELECT status, notes FROM reservations WHERE idreservations = ?",
        [b.reservationId],
      );
      assert.equal(late.status, "cancelada");
      assert.match(late.notes, /PAGADA TARDE/);
    } finally {
      mp.restore();
    }
  },
);

test(
  "panel: turno fijo semanal saltea fechas ocupadas y se cancela en serie",
  opts,
  async () => {
    const res = await api("POST", "/bookings/admin", {
      token: tokens.tenis,
      body: {
        facilityId: TENIS,
        date: plusDays(-4), // la semana siguiente cae en DAY a las 08:00 (ocupado)
        start: "08:00",
        end: "09:00",
        clientName: "TEST Fijo",
        clientPhone: "3435000000",
        price: 10000,
        weeks: 4,
      },
    });
    assert.equal(res.status, 201);
    assert.equal(res.data.data.created.length, 3);
    assert.deepEqual(res.data.data.skipped, [DAY]);

    const firstId = res.data.data.created[1].id;
    const cancel = await api("PATCH", `/bookings/admin/${firstId}/status`, {
      token: tokens.tenis,
      body: { status: "cancelada", cancelSeries: true },
    });
    assert.equal(
      cancel.data.data.updated,
      2,
      "cancela esa fecha y las siguientes",
    );
  },
);

test("panel: cada rol gestiona solo su disciplina", opts, async () => {
  assert.equal(
    (
      await api("GET", `/bookings/admin/day?sport=tenis&date=${DAY}`, {
        token: tokens.tenis,
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await api("GET", `/bookings/admin/day?sport=padel&date=${DAY}`, {
        token: tokens.tenis,
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await api("GET", `/bookings/admin/day?sport=futbol_5&date=${DAY}`, {
        token: tokens.futbol,
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await api("GET", `/bookings/admin/day?sport=padel&date=${DAY}`, {
        token: tokens.admin,
      })
    ).status,
    200,
  );

  const padel = await api("POST", "/bookings/admin", {
    token: tokens.tenis,
    body: {
      facilityId: PADEL,
      date: DAY,
      start: "10:00",
      end: "11:30",
      clientName: "TEST X",
      clientPhone: "3435000000",
      price: 1,
    },
  });
  assert.equal(padel.status, 403);

  const day = await api("GET", `/bookings/admin/day?sport=tenis&date=${DAY}`, {
    token: tokens.tenis,
  });
  const r = day.data.data.reservations.find(
    (x) => x.clientName === "Socio Jugador",
  );
  assert.equal(r.source, "online");
  assert.equal(r.isMember, true);
});
