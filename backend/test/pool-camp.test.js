// Integración de pileta, colonia, configuración y cobros genéricos.
// Ejecutar con: RUN_DB_TESTS=1 node --test test/pool-camp.test.js
// SOLO contra una base de PRUEBA (ver README).
require("dotenv").config({ quiet: true });
const test = require("node:test");
const assert = require("node:assert/strict");

const enabled = process.env.RUN_DB_TESTS === "1";
const opts = { skip: !enabled && "RUN_DB_TESTS no está activado" };

let server;
let base;
let pool;
let adminToken;
let poolToken;
let tenisToken;
let originalSettings;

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

function mockMercadoPago() {
  const mp = require("../src/config/mercadopago.js");
  const created = [];
  const originalCreate = mp.preferenceClient.create;
  const originalGet = mp.paymentClient.get;
  mp.preferenceClient.create = async ({ body }) => {
    created.push(body);
    return {
      init_point: "https://mp.test/checkout",
      sandbox_init_point: "https://mp.test/sandbox",
    };
  };
  return {
    created,
    approve(paymentId, externalReference, amount) {
      mp.paymentClient.get = async () => ({
        id: paymentId,
        status: "approved",
        currency_id: "ARS",
        transaction_amount: amount,
        payment_type_id: "account_money",
        external_reference: externalReference,
      });
    },
    restore() {
      mp.preferenceClient.create = originalCreate;
      mp.paymentClient.get = originalGet;
    },
  };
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
  process.env.MERCADO_PAGO_ACCESS_TOKEN ||= "TEST-token";
  pool = require("../src/config/db.js");
  const { runMigrations } = require("../src/config/migrations.js");
  await runMigrations(pool, () => {});
  const settings = require("../src/services/settings.service.js");
  await settings.load();
  const [rows] = await pool.query(
    "SELECT setting_key, value FROM club_settings",
  );
  originalSettings = rows;

  const app = require("../src/app.js");
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  base = `http://127.0.0.1:${server.address().port}/api`;

  await pool.query("DELETE FROM pool_passes WHERE holder_dni LIKE '7800%'");
  await pool.query(
    "DELETE FROM charges WHERE payer_dni LIKE '7800%' OR description LIKE '%TEST%'",
  );
  await pool.query(
    "DELETE FROM camp_registrations WHERE minor_full_name LIKE 'TEST %'",
  );
  await pool.query("DELETE FROM members WHERE dni LIKE '7800%'");

  // Socio al día con un hijo en el grupo familiar.
  await pool.query(
    `INSERT INTO members (dni, first_name, last_name, phone, status, category, paid_until, family_members)
     VALUES ('78000001', 'Socia', 'Al Dia', '3435000000', 'active', 'familiar', ?, ?)`,
    [
      plusDays(60),
      JSON.stringify([{ fullName: "Hijo Socio", dni: "78000002" }]),
    ],
  );
  // Socio con la cuota vencida.
  await pool.query(
    `INSERT INTO members (dni, first_name, last_name, phone, status, category, paid_until)
     VALUES ('78000003', 'Socio', 'Moroso', '3435000000', 'debtor', 'general', ?)`,
    [plusDays(-40)],
  );

  adminToken = await login("t-admin@test.local");
  poolToken = await login("t-pileta@test.local");
  tenisToken = await login("t-tenis@test.local");

  // Temporada en curso y precios confirmados para las pruebas.
  const pileta = await settings.get("pileta");
  await settings.update("pileta", {
    ...pileta,
    precios_confirmados: true,
    venta_online: true,
    temporada_inicio: plusDays(-5),
    temporada_fin: plusDays(60),
  });
  const colonia = await settings.get("colonia");
  await settings.update("colonia", {
    ...colonia,
    precios_confirmados: true,
    inscripcion_abierta: true,
    pago_online: true,
    fecha_inicio: plusDays(10),
    turnos: [
      { clave: "mañana", nombre: "Turno mañana", horario: "8 a 12", cupo: 2 },
      { clave: "tarde", nombre: "Turno tarde", horario: "14 a 18", cupo: 50 },
    ],
  });
});

test.after(async () => {
  if (!enabled) return;
  await pool.query("DELETE FROM pool_passes WHERE holder_dni LIKE '7800%'");
  await pool.query(
    "DELETE FROM charges WHERE payer_dni LIKE '7800%' OR description LIKE '%TEST%'",
  );
  await pool.query(
    "DELETE FROM camp_registrations WHERE minor_full_name LIKE 'TEST %'",
  );
  await pool.query("DELETE FROM members WHERE dni LIKE '7800%'");
  await pool.query("DELETE FROM club_settings");
  for (const row of originalSettings) {
    await pool.query(
      "INSERT INTO club_settings (setting_key, value) VALUES (?, ?)",
      [
        row.setting_key,
        typeof row.value === "string" ? row.value : JSON.stringify(row.value),
      ],
    );
  }
  server?.close();
  await pool.end();
});

test(
  "configuración: pública sin login, edición solo administración y validada",
  opts,
  async () => {
    const pub = await api("GET", "/settings/public");
    assert.equal(pub.status, 200);
    assert.ok(Array.isArray(pub.data.data.pileta.abonos));
    assert.equal(
      pub.data.data.cuota_social,
      undefined,
      "no expone secciones internas",
    );

    const settings = require("../src/services/settings.service.js");
    const turnos = {
      ...(await settings.get("turnos")),
      sena_porcentaje: 20,
      cancelacion_horas: 12,
    };
    assert.equal(
      (
        await api("PUT", "/settings/turnos", {
          token: tenisToken,
          body: turnos,
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await api("PUT", "/settings/turnos", {
          token: adminToken,
          body: turnos,
        })
      ).status,
      200,
    );
    const bad = await api("PUT", "/settings/turnos", {
      token: adminToken,
      body: { ...turnos, sena_porcentaje: 150 },
    });
    assert.equal(bad.status, 400);
  },
);

test(
  "cuota social: el valor del panel reemplaza al del servidor",
  opts,
  async () => {
    const fees = require("../src/utils/fees.js");
    const settings = require("../src/services/settings.service.js");
    await settings.update("cuota_social", { monto: 7777 });
    assert.equal(fees.getBaseMonthlyFee(), 7777);
    await settings.update("cuota_social", { monto: null });
  },
);

test(
  "pileta: precio de socio para el titular y el familiar al día, no para el moroso",
  opts,
  async () => {
    const q = async (dni) =>
      (await api("GET", `/pool/quote?tipo=diario&dni=${dni}`)).data.data;
    const titular = await q("78000001");
    const hijo = await q("78000002");
    const moroso = await q("78000003");
    const externo = await q("78009999");
    assert.equal(titular.isMember, true);
    assert.equal(hijo.isMember, true);
    assert.equal(moroso.isMember, false);
    assert.equal(moroso.memberWithDebt, true);
    assert.equal(externo.isMember, false);
    assert.ok(titular.price < externo.price);
  },
);

test(
  "pileta: compra online, pago por webhook (x3) activa una vez y entrega el código",
  opts,
  async () => {
    const mp = mockMercadoPago();
    try {
      const buy = await api("POST", "/pool/buy", {
        body: {
          tipo: "pack10",
          dni: "78009999",
          fullName: "Externo Prueba",
          phone: "3435111111",
        },
      });
      assert.equal(buy.status, 201);
      assert.equal(buy.data.data.status, "pendiente_pago");
      assert.equal(
        buy.data.data.code,
        null,
        "el código no se entrega antes de pagar",
      );
      assert.equal(buy.data.data.checkoutUrl, "https://mp.test/checkout");
      assert.match(mp.created[0].external_reference, /^charge:\d+$/);
      assert.match(
        mp.created[0].back_urls.success,
        /\/pileta\/libre\?mp=retorno$/,
      );

      const ref = mp.created[0].external_reference;
      const price = mp.created[0].items[0].unit_price;
      const paymentId = String(7100000000 + Math.floor(Math.random() * 1e6));
      mp.approve(paymentId, ref, price);

      const results = await Promise.all([
        api("POST", `/payments/webhook?type=payment&data.id=${paymentId}`),
        api("POST", "/payments/confirm-return", { body: { paymentId } }),
        api("POST", `/payments/webhook?type=payment&data.id=${paymentId}`),
      ]);
      results.forEach((r) => assert.equal(r.status, 200));

      const ret = await api("POST", "/payments/confirm-return", {
        body: { paymentId },
      });
      const pass = ret.data.charge.pass;
      assert.ok(
        pass && /^[2-9A-Z]{8}$/.test(pass.code),
        "devuelve el código del abono",
      );
      assert.equal(pass.entriesTotal, 10);

      const [[row]] = await pool.query(
        "SELECT * FROM pool_passes WHERE code = ?",
        [pass.code],
      );
      assert.equal(row.status, "activo");
      const [charges] = await pool.query(
        "SELECT * FROM charges WHERE mp_payment_id = ?",
        [paymentId],
      );
      assert.equal(charges.length, 1);
      assert.equal(charges[0].status, "pagado");
    } finally {
      mp.restore();
    }
  },
);

test(
  "pileta: precios sin confirmar bloquean la venta online pero no la de ventanilla",
  opts,
  async () => {
    const settings = require("../src/services/settings.service.js");
    const pileta = await settings.get("pileta");
    await settings.update("pileta", { ...pileta, precios_confirmados: false });
    try {
      const buy = await api("POST", "/pool/buy", {
        body: {
          tipo: "diario",
          dni: "78009998",
          fullName: "Externo Dos",
          phone: "3435111111",
        },
      });
      assert.equal(buy.status, 403);
      const sell = await api("POST", "/pool/sell", {
        token: poolToken,
        body: {
          tipo: "diario",
          dni: "78009998",
          fullName: "Externo Dos",
          paymentMethod: "efectivo",
        },
      });
      assert.equal(sell.status, 201);
      assert.equal(sell.data.data.status, "activo");
    } finally {
      await settings.update("pileta", { ...pileta, precios_confirmados: true });
    }
  },
);

test(
  "pileta: ingreso descuenta entradas, reingreso del día no, y sin entradas se rechaza",
  opts,
  async () => {
    const sell = await api("POST", "/pool/sell", {
      token: poolToken,
      body: {
        tipo: "diario",
        dni: "78000002",
        fullName: "Hijo Socio",
        paymentMethod: "efectivo",
      },
    });
    assert.equal(sell.status, 201);
    const code = sell.data.data.code;

    const first = await api("POST", "/pool/checkin", {
      token: poolToken,
      body: { identifier: code.toLowerCase() },
    });
    assert.equal(first.data.data.allowed, true);
    assert.equal(first.data.data.reentry, false);
    assert.equal(first.data.data.pass.entries_left, 0);

    const again = await api("POST", "/pool/checkin", {
      token: poolToken,
      body: { identifier: code },
    });
    assert.equal(again.data.data.allowed, true);
    assert.equal(again.data.data.reentry, true);

    // Otro día: sin entradas.
    await pool.query(
      "UPDATE pool_entries e JOIN pool_passes p ON p.id = e.pass_id SET e.entry_date = ? WHERE p.code = ?",
      [plusDays(-1), code],
    );
    const noEntries = await api("POST", "/pool/checkin", {
      token: poolToken,
      body: { identifier: code },
    });
    assert.equal(noEntries.data.data.allowed, false);

    // Ingreso por DNI con un abono de temporada.
    await api("POST", "/pool/sell", {
      token: poolToken,
      body: {
        tipo: "temporada",
        dni: "78000001",
        fullName: "Socia Al Dia",
        paymentMethod: "transferencia",
      },
    });
    const byDni = await api("POST", "/pool/checkin", {
      token: poolToken,
      body: { identifier: "78.000.001" },
    });
    assert.equal(byDni.data.data.allowed, true);
    assert.equal(byDni.data.data.pass.entries_left, null);

    const unknown = await api("POST", "/pool/checkin", {
      token: poolToken,
      body: { identifier: "ZZZZZZZZ" },
    });
    assert.equal(unknown.data.data.allowed, false);

    // Otro rol no puede controlar ingresos.
    assert.equal(
      (
        await api("POST", "/pool/checkin", {
          token: tenisToken,
          body: { identifier: code },
        })
      ).status,
      403,
    );

    const summary = await api("GET", "/pool/summary", { token: poolToken });
    assert.ok(summary.data.data.people >= 1); // las entradas anteriores se movieron a ayer
    assert.ok(summary.data.data.sales.total > 0);
  },
);

test("pileta: abono pendiente que vence se anula", opts, async () => {
  const mp = mockMercadoPago();
  try {
    const buy = await api("POST", "/pool/buy", {
      body: {
        tipo: "diario",
        dni: "78009997",
        fullName: "Externo Tres",
        phone: "3435111111",
      },
    });
    await pool.query(
      "UPDATE charges SET expires_at = '2000-01-01 00:00:00' WHERE id = ?",
      [buy.data.data.chargeId],
    );
    const chargeService = require("../src/services/charge.service.js");
    await chargeService.expirePending();
    const [[pass]] = await pool.query(
      "SELECT status FROM pool_passes WHERE id = ?",
      [buy.data.data.passId],
    );
    assert.equal(pass.status, "anulado");
  } finally {
    mp.restore();
  }
});

test(
  "colonia: cupo por turno, lista de espera, precio de socio verificado y pago online",
  opts,
  async () => {
    const mp = mockMercadoPago();
    try {
      const child = (name, extra = {}) => ({
        minorFullName: `TEST ${name}`,
        minorBirthDate: "2018-05-10",
        guardianName: "Adulto Prueba",
        guardianPhone: "3435111111",
        shift: "mañana",
        isMember: true, // tildado a mano: no alcanza para tener precio de socio
        ...extra,
      });

      const a = await api("POST", "/camp-registrations", {
        body: child("Uno", { dni: "78000002" }),
      });
      const b = await api("POST", "/camp-registrations", {
        body: child("Dos", { dni: "78009990" }),
      });
      const c = await api("POST", "/camp-registrations", {
        body: child("Tres"),
      });
      assert.equal(a.status, 201);
      assert.equal(a.data.data.status, "pendiente");
      assert.equal(a.data.data.isMember, true, "familiar de socio al día");
      assert.equal(b.data.data.isMember, false, "tildar 'socio' no alcanza");
      assert.ok(a.data.data.amount < b.data.data.amount);
      assert.equal(a.data.data.checkoutUrl, "https://mp.test/checkout");
      assert.equal(c.data.data.status, "lista_espera");
      assert.equal(c.data.data.checkoutUrl, null);

      const avail = await api("GET", "/camp-registrations/availability");
      const manana = avail.data.data.find((t) => t.clave === "mañana");
      assert.equal(manana.disponibles, 0);

      // Edad fuera de rango
      const old = await api("POST", "/camp-registrations", {
        body: child("Grande", { minorBirthDate: "2005-01-01", shift: "tarde" }),
      });
      assert.equal(old.status, 400);

      // Pago online de "Uno" -> confirmado
      const ref = mp.created.find((p) =>
        p.items[0].title.includes("TEST Uno"),
      ).external_reference;
      const paymentId = String(7200000000 + Math.floor(Math.random() * 1e6));
      mp.approve(paymentId, ref, a.data.data.amount);
      await api("POST", `/payments/webhook?type=payment&data.id=${paymentId}`);
      const [[reg]] = await pool.query(
        "SELECT status FROM camp_registrations WHERE idcamp_registrations = ?",
        [a.data.data.id],
      );
      assert.equal(reg.status, "confirmado");

      // Pago en el club de "Dos"
      const pay = await api(
        "POST",
        `/camp-registrations/${b.data.data.id}/payments`,
        {
          token: adminToken,
          body: { paymentMethod: "efectivo", amount: b.data.data.amount },
        },
      );
      assert.equal(pay.status, 201);
      assert.equal(pay.data.data.status, "confirmado");
      const again = await api(
        "POST",
        `/camp-registrations/${b.data.data.id}/payments`,
        {
          token: adminToken,
          body: { paymentMethod: "efectivo", amount: b.data.data.amount },
        },
      );
      assert.equal(again.status, 409, "no se cobra dos veces");

      const list = await api("GET", "/camp-registrations", {
        token: adminToken,
      });
      const listed = list.data.data.find(
        (r) => r.idcamp_registrations === b.data.data.id,
      );
      assert.equal(listed.payment_status, "pagado");
    } finally {
      mp.restore();
    }
  },
);

test(
  "colonia: inscripción cerrada rechaza el formulario público pero no al personal",
  opts,
  async () => {
    const settings = require("../src/services/settings.service.js");
    const colonia = await settings.get("colonia");
    await settings.update("colonia", {
      ...colonia,
      inscripcion_abierta: false,
    });
    try {
      const body = {
        minorFullName: "TEST Cerrada",
        minorBirthDate: "2018-05-10",
        guardianName: "Adulto Prueba",
        guardianPhone: "3435111111",
        shift: "tarde",
      };
      assert.equal(
        (await api("POST", "/camp-registrations", { body })).status,
        403,
      );
      const staff = await api("POST", "/camp-registrations", {
        token: adminToken,
        body,
      });
      assert.equal(staff.status, 201);
      assert.equal(staff.data.data.status, "confirmado");
    } finally {
      await settings.update("colonia", {
        ...colonia,
        inscripcion_abierta: true,
      });
    }
  },
);
