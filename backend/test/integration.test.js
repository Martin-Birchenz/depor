// Pruebas de integración contra una base MySQL/MariaDB de PRUEBA.
// Ejecutar con: RUN_DB_TESTS=1 node --test test/integration.test.js
// Necesita la estructura de la base cargada y usuarios de prueba con la
// clave TEST_USER_PASSWORD (ver README). NUNCA apuntar a producción.
require("dotenv").config();
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");

const enabled = process.env.RUN_DB_TESTS === "1";
const opts = { skip: !enabled && "RUN_DB_TESTS no está activado" };

let server;
let base;
let pool;

async function api(method, path, { token, body, headers = {} } = {}) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* sin cuerpo JSON */
  }
  return { status: res.status, data };
}

async function login(email) {
  const { data } = await api("POST", "/auth/login", {
    body: { email, password: process.env.TEST_USER_PASSWORD || "Test1234!" },
  });
  return data?.data?.token;
}

test.before(async () => {
  if (!enabled) return;
  process.env.MERCADO_PAGO_ACCESS_TOKEN ||= "TEST-token";
  process.env.VALOR_CUOTA_SOCIO = "5000";
  pool = require("../src/config/db.js");
  const { runMigrations } = require("../src/config/migrations.js");
  await runMigrations(pool, () => {});
  const app = require("../src/app.js");
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  base = `http://127.0.0.1:${server.address().port}/api`;
  await pool.query("DELETE FROM reservations WHERE client_name LIKE 'TEST %'");
  await pool.query("DELETE FROM members WHERE dni LIKE '7700%'");
});

test.after(async () => {
  if (!enabled) return;
  await pool.query("DELETE FROM reservations WHERE client_name LIKE 'TEST %'");
  await pool.query("DELETE FROM members WHERE dni LIKE '7700%'");
  server?.close();
  await pool.end();
});

test(
  "alta pública ignora estado, vencimiento, categoría honoraria y N° de socio",
  opts,
  async () => {
    const { status, data } = await api("POST", "/members", {
      body: {
        dni: "77000001",
        firstName: "Prueba",
        lastName: "Publica",
        phone: "3435000000",
        category: "honorario",
        status: "active",
        paidUntil: "2099-12-31",
        memberNumber: 1,
      },
    });
    assert.equal(status, 201);
    const [[row]] = await pool.query(
      "SELECT * FROM members WHERE dni = '77000001'",
    );
    assert.equal(row.status, "debtor");
    assert.equal(row.category, "general");
    assert.equal(row.paid_until, null);
    assert.notEqual(row.member_number, 1);
  },
);

test(
  "pago MP: cinco avisos simultáneos acreditan una sola vez",
  opts,
  async () => {
    const [ins] = await pool.query(
      `INSERT INTO members (dni, first_name, last_name, phone, status, category, paid_until)
     VALUES ('77000002', 'Pago', 'Concurrente', '3435000000', 'debtor', 'general', NULL)`,
    );
    const memberId = ins.insertId;
    const paymentId = String(9000000000 + Math.floor(Math.random() * 1e6));

    const mp = require("../src/config/mercadopago.js");
    const original = mp.paymentClient.get;
    mp.paymentClient.get = async () => {
      await new Promise((r) => setTimeout(r, 20));
      return {
        id: paymentId,
        status: "approved",
        currency_id: "ARS",
        transaction_amount: 15000,
        payment_type_id: "account_money",
        external_reference: `member_fee:${memberId}:3`,
      };
    };

    try {
      const results = await Promise.all([
        api("POST", "/payments/webhook?type=payment&data.id=" + paymentId),
        api("POST", "/payments/confirm-return", { body: { paymentId } }),
        api("POST", "/payments/webhook?type=payment&data.id=" + paymentId),
        api("POST", "/payments/confirm-return", { body: { paymentId } }),
        api("POST", "/payments/webhook?type=payment&data.id=" + paymentId),
      ]);
      for (const r of results) assert.equal(r.status, 200);

      const [payments] = await pool.query(
        "SELECT * FROM member_payments WHERE member_id = ?",
        [memberId],
      );
      assert.equal(payments.length, 1, "debe existir un solo registro de pago");
      assert.equal(Number(payments[0].amount), 15000);
      assert.equal(Number(payments[0].expected_amount), 15000);

      const {
        todayAR,
        addMonths,
        toDateStr,
      } = require("../src/utils/dates.js");
      const [[member]] = await pool.query(
        "SELECT * FROM members WHERE idmembers = ?",
        [memberId],
      );
      assert.equal(member.status, "active");
      assert.equal(toDateStr(member.paid_until), addMonths(todayAR(), 3));
    } finally {
      mp.paymentClient.get = original;
    }
  },
);

test(
  "webhook con firma inválida se rechaza cuando hay secreto configurado",
  opts,
  async () => {
    process.env.MERCADO_PAGO_WEBHOOK_SECRET = "secreto-de-prueba";
    try {
      const bad = await api(
        "POST",
        "/payments/webhook?type=payment&data.id=123",
        {
          headers: { "x-signature": "ts=1,v1=deadbeef", "x-request-id": "abc" },
        },
      );
      assert.equal(bad.status, 401);

      const ts = String(Math.floor(Date.now() / 1000));
      const manifest = `id:123;request-id:abc;ts:${ts};`;
      const v1 = crypto
        .createHmac("sha256", "secreto-de-prueba")
        .update(manifest)
        .digest("hex");
      const mp = require("../src/config/mercadopago.js");
      const original = mp.paymentClient.get;
      mp.paymentClient.get = async () => ({ id: "123", status: "pending" });
      try {
        const good = await api(
          "POST",
          "/payments/webhook?type=payment&data.id=123",
          {
            headers: {
              "x-signature": `ts=${ts},v1=${v1}`,
              "x-request-id": "abc",
            },
          },
        );
        assert.equal(good.status, 200);
      } finally {
        mp.paymentClient.get = original;
      }
    } finally {
      delete process.env.MERCADO_PAGO_WEBHOOK_SECRET;
    }
  },
);

test("consulta pública de cuota enmascara DNI y apellido", opts, async () => {
  const { status, data } = await api(
    "GET",
    "/payments/check-debt?identifier=77000002",
  );
  assert.equal(status, 200);
  assert.equal(data.dni, "•••002");
  assert.equal(data.lastName, "C.");
});

test(
  "permisos: juveniles entra a su módulo y tienda no ve el padrón",
  opts,
  async () => {
    const juv = await login("t-juv@test.local");
    const tienda = await login("t-tienda@test.local");
    assert.ok(juv && tienda, "faltan usuarios de prueba");
    assert.equal(
      (await api("GET", "/youth/categories", { token: juv })).status,
      200,
    );
    assert.equal(
      (await api("GET", "/dashboard/metrics", { token: tienda })).status,
      403,
    );
    assert.equal((await api("GET", "/members", { token: tienda })).status, 403);
  },
);

test("salón acepta notas largas y bloquea la misma jornada", opts, async () => {
  const salon = await login("t-salon@test.local");
  const body = {
    facility_id: 11,
    reservation_date: "2031-01-10",
    shift: "noche",
    client_name: "TEST Cliente",
    client_phone: "3435111111",
    final_price: 45000,
    notes: "Cumpleaños de 15, traen DJ propio y decoración desde las 17 hs",
  };
  assert.equal(
    (await api("POST", "/salon/reservations", { token: salon, body })).status,
    201,
  );
  assert.equal(
    (await api("POST", "/salon/reservations", { token: salon, body })).status,
    409,
  );
  const mediodia = await api("POST", "/salon/reservations", {
    token: salon,
    body: { ...body, shift: "mediodia", notes: "almuerzo, no es de noche" },
  });
  assert.equal(mediodia.status, 201);
});

test(
  "tenis: pedidos simultáneos al mismo horario generan un solo turno",
  opts,
  async () => {
    const tenis = await login("t-tenis@test.local");
    const body = {
      facility_id: 2,
      reservation_date: "2031-02-01",
      start_time: "18:00",
      end_time: "19:00",
      client_name: "TEST Concurrente",
      client_phone: "3435111111",
      final_price: 10000,
    };
    const results = await Promise.all(
      Array.from({ length: 6 }, () =>
        api("POST", "/tennis/reservations", { token: tenis, body }),
      ),
    );
    assert.equal(results.filter((r) => r.status === 201).length, 1);
    assert.equal(results.filter((r) => r.status === 409).length, 5);

    // Una cancha de pádel no se puede reservar desde el módulo de tenis.
    const wrong = await api("POST", "/tennis/reservations", {
      token: tenis,
      body: { ...body, facility_id: 4, start_time: "10:00", end_time: "11:00" },
    });
    assert.equal(wrong.status, 404);

    // Hora de fin anterior a la de inicio.
    const inverted = await api("POST", "/tennis/reservations", {
      token: tenis,
      body: { ...body, start_time: "20:00", end_time: "19:00" },
    });
    assert.equal(inverted.status, 400);
  },
);

test("tenis no puede cancelar un alquiler del salón", opts, async () => {
  const tenis = await login("t-tenis@test.local");
  const [[salonRes]] = await pool.query(
    "SELECT idreservations FROM reservations WHERE client_name = 'TEST Cliente' LIMIT 1",
  );
  const r = await api(
    "PATCH",
    `/tennis/reservations/${salonRes.idreservations}/status`,
    {
      token: tenis,
      body: { status: "cancelada" },
    },
  );
  assert.equal(r.status, 404);
});

test("pago en secretaría queda en el historial", opts, async () => {
  const admin = await login("t-admin@test.local");
  const [[m]] = await pool.query(
    "SELECT idmembers FROM members WHERE dni = '77000001'",
  );
  const r = await api("POST", `/members/${m.idmembers}/payments`, {
    token: admin,
    body: { months: 2, amount: 10000, paymentMethod: "efectivo" },
  });
  assert.equal(r.status, 201);
  const hist = await api("GET", `/members/${m.idmembers}/payments`, {
    token: admin,
  });
  assert.equal(hist.data.data.length, 1);
  assert.equal(hist.data.data[0].source, "secretaria");
  assert.equal(hist.data.data[0].created_by_name, "T Admin");
});
