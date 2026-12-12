// Comportamiento sin Mercado Pago configurado (situación actual del club):
// todo funciona y se cobra en el club; no se ofrece ni se crea ningún pago
// online. Ejecutar con: RUN_DB_TESTS=1 node --test test/no-mercadopago.test.js
require("dotenv").config({ quiet: true });
delete process.env.MERCADO_PAGO_ACCESS_TOKEN;
const test = require("node:test");
const assert = require("node:assert/strict");

const enabled = process.env.RUN_DB_TESTS === "1";
const opts = { skip: !enabled && "RUN_DB_TESTS no está activado" };

let server;
let base;
let pool;
let settings;
let saved;

async function api(method, path, body) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json().catch(() => null) };
}

const today = new Date().toLocaleDateString("en-CA", {
  timeZone: "America/Argentina/Buenos_Aires",
});
const plusDays = (n) => {
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

test.before(async () => {
  if (!enabled) return;
  process.env.BOOKING_HOURLY_LIMIT = "500";
  pool = require("../src/config/db.js");
  const { runMigrations } = require("../src/config/migrations.js");
  await runMigrations(pool, () => {});
  settings = require("../src/services/settings.service.js");
  await settings.load();
  saved = JSON.parse(JSON.stringify(await settings.getAll()));
  await settings.update("pileta", {
    ...saved.pileta,
    precios_confirmados: true,
    venta_online: true,
    temporada_inicio: plusDays(-5),
    temporada_fin: plusDays(60),
  });
  await settings.update("colonia", {
    ...saved.colonia,
    precios_confirmados: true,
    pago_online: true,
    inscripcion_abierta: true,
  });
  await settings.update("turnos", {
    ...saved.turnos,
    reserva_online: true,
    sena_porcentaje: 30,
  });
  const app = require("../src/app.js");
  await new Promise((r) => {
    server = app.listen(0, r);
  });
  base = `http://127.0.0.1:${server.address().port}/api`;
});

test.after(async () => {
  if (!enabled) return;
  await pool.query("DELETE FROM reservations WHERE client_name = 'Sin MP'");
  await pool.query(
    "DELETE FROM camp_registrations WHERE minor_full_name = 'TEST Sin MP'",
  );
  await pool.query("DELETE FROM pool_passes WHERE holder_dni = '81000001'");
  for (const key of ["pileta", "colonia", "turnos"])
    await settings.update(key, saved[key]);
  server?.close();
  await pool.end();
});

test("la web sabe que no hay pagos online", opts, async () => {
  const r = await api("GET", "/settings/public");
  assert.equal(r.data.data.pagos_online, false);
});

test(
  "pileta: compra online rechazada sin dejar abonos colgados",
  opts,
  async () => {
    const r = await api("POST", "/pool/buy", {
      tipo: "diario",
      dni: "81000001",
      fullName: "Sin MP",
      phone: "3435000000",
    });
    assert.equal(r.status, 403);
    const [rows] = await pool.query(
      "SELECT id FROM pool_passes WHERE holder_dni = '81000001'",
    );
    assert.equal(rows.length, 0);
  },
);

test(
  "turnos: sin Mercado Pago no se pide seña y el turno queda confirmado",
  opts,
  async () => {
    const av = await api(
      "GET",
      `/bookings/availability?sport=tenis&date=${plusDays(4)}`,
    );
    assert.equal(av.data.data.depositPercent, 0);
    const r = await api("POST", "/bookings", {
      facilityId: 2,
      date: plusDays(4),
      start: "12:00",
      dni: "81000002",
      fullName: "Sin MP",
      phone: "3435000000",
    });
    assert.equal(r.status, 201);
    assert.equal(r.data.data.status, "confirmada");
    assert.equal(r.data.data.deposit, 0);
    assert.equal(r.data.data.checkoutUrl, null);
  },
);

test(
  "cuota social y colonia: sin link de pago, se cobra en el club",
  opts,
  async () => {
    const pref = await api("POST", "/payments/create-preference", {
      memberId: 1,
      months: 1,
    });
    assert.equal(pref.status, 503);
    const camp = await api("POST", "/camp-registrations", {
      minorFullName: "TEST Sin MP",
      minorBirthDate: "2018-05-10",
      guardianName: "Adulto",
      guardianPhone: "3435000000",
      shift: "tarde",
    });
    assert.equal(camp.status, 201);
    assert.equal(camp.data.data.checkoutUrl, null);
    assert.equal(camp.data.data.status, "pendiente");
  },
);
