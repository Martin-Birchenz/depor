// Integración de cursos/escuelitas y carnet digital.
// Ejecutar con: RUN_DB_TESTS=1 node --test test/course-card.test.js
// SOLO contra una base de PRUEBA (ver README).
require("dotenv").config({ quiet: true });
const test = require("node:test");
const assert = require("node:assert/strict");

const enabled = process.env.RUN_DB_TESTS === "1";
const opts = { skip: !enabled && "RUN_DB_TESTS no está activado" };

let server;
let base;
let pool;
const tokens = {};
let courseId;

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
const period = today.slice(0, 7);
const plusDays = (n) => {
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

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

const student = (extra = {}) => ({
  studentName: "Alumno Prueba",
  dni: "80000010",
  phone: "3435111111",
  ...extra,
});

async function cleanup() {
  await pool.query("DELETE FROM courses WHERE name LIKE 'TEST %'");
  await pool.query(
    "DELETE FROM charges WHERE kind = 'course' AND payer_dni LIKE '8000%'",
  );
  await pool.query("DELETE FROM members WHERE dni LIKE '8000%'");
}

test.before(async () => {
  if (!enabled) return;
  process.env.MERCADO_PAGO_ACCESS_TOKEN ||= "TEST-token";
  process.env.ENROLL_HOURLY_LIMIT = "500";
  pool = require("../src/config/db.js");
  const { runMigrations } = require("../src/config/migrations.js");
  await runMigrations(pool, () => {});
  const app = require("../src/app.js");
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  base = `http://127.0.0.1:${server.address().port}/api`;
  await cleanup();
  await pool.query(
    `INSERT INTO members (dni, first_name, last_name, phone, status, category, paid_until, family_members)
     VALUES ('80000001', 'Madre', 'Socia', '3435000000', 'active', 'familiar', ?, ?)`,
    [
      plusDays(60),
      JSON.stringify([{ fullName: "Hijo Socio", dni: "80000002" }]),
    ],
  );
  for (const r of ["admin", "cursos", "tienda"])
    tokens[r] = await login(`t-${r}@test.local`);
});

test.after(async () => {
  if (!enabled) return;
  await cleanup();
  server?.close();
  await pool.end();
});

test("cursos: alta desde el panel y permisos", opts, async () => {
  const body = {
    name: "TEST Natación infantil",
    discipline: "Natación",
    coach_name: "Profe Prueba",
    schedule: "Lun y Mié 18 hs",
    capacity: 2,
    monthly_fee: 20000,
    member_monthly_fee: 14000,
  };
  assert.equal(
    (await api("POST", "/courses", { token: tokens.tienda, body })).status,
    403,
  );
  const res = await api("POST", "/courses", { token: tokens.cursos, body });
  assert.equal(res.status, 201);
  courseId = res.data.data.id;

  const pub = await api("GET", "/courses/public");
  const c = pub.data.data.find((x) => x.id === courseId);
  assert.equal(c.available, 2);
  assert.equal(c.enrolled, undefined, "no expone datos internos");
});

test(
  "cursos: inscripción pública, precio de socio, cupo y lista de espera",
  opts,
  async () => {
    const mp = mockMercadoPago();
    try {
      const socio = await api("POST", `/courses/${courseId}/enroll`, {
        body: student({ studentName: "Hijo Socio", dni: "80000002" }),
      });
      assert.equal(socio.status, 201);
      assert.equal(socio.data.data.isMember, true);
      assert.equal(socio.data.data.firstFee, 14000);
      assert.equal(socio.data.data.checkoutUrl, "https://mp.test/checkout");

      // Socio por el DNI del adulto responsable.
      const porTutor = await api("POST", `/courses/${courseId}/enroll`, {
        body: student({ dni: "80000011", guardianDni: "80000001" }),
      });
      assert.equal(porTutor.data.data.isMember, true);

      const espera = await api("POST", `/courses/${courseId}/enroll`, {
        body: student({ dni: "80000012" }),
      });
      assert.equal(espera.data.data.status, "lista_espera");
      assert.equal(espera.data.data.firstFee, 0);

      const dup = await api("POST", `/courses/${courseId}/enroll`, {
        body: student({ dni: "80000012" }),
      });
      assert.equal(dup.status, 409);

      // Pago online de la primera cuota.
      const ref = mp.created[0].external_reference;
      const pid = String(7500000000 + Math.floor(Math.random() * 1e6));
      mp.approve(pid, ref, 14000);
      await api("POST", `/payments/webhook?type=payment&data.id=${pid}`);
      const list = await api("GET", `/courses/${courseId}/enrollments`, {
        token: tokens.cursos,
      });
      const hijo = list.data.data.find((e) => e.student_dni === "80000002");
      assert.equal(hijo.fee_status, "pagado");
      assert.equal(hijo.fee_source, "mercadopago");
    } finally {
      mp.restore();
    }
  },
);

test(
  "cursos: cuotas mensuales idempotentes, cobro en el club y consulta por DNI",
  opts,
  async () => {
    const first = await api("POST", "/courses/fees/generate", {
      token: tokens.cursos,
      body: { period: "2031-05" },
    });
    const again = await api("POST", "/courses/fees/generate", {
      token: tokens.cursos,
      body: { period: "2031-05" },
    });
    assert.ok(first.data.data.created >= 2);
    assert.equal(again.data.data.created, 0, "no duplica cuotas");

    const pending = await api("GET", "/courses/fees/pending?dni=80000011");
    assert.equal(pending.status, 200);
    assert.ok(pending.data.data.length >= 1);
    assert.equal(pending.data.data[0].student, "Alumno", "solo nombre de pila");

    // El pago online exige el DNI del alumno.
    const feeId = pending.data.data[0].id;
    const mp = mockMercadoPago();
    try {
      assert.equal(
        (
          await api("POST", `/courses/fees/${feeId}/checkout`, {
            body: { dni: "99999999" },
          })
        ).status,
        404,
      );
      assert.equal(
        (
          await api("POST", `/courses/fees/${feeId}/checkout`, {
            body: { dni: "80000011" },
          })
        ).status,
        200,
      );
    } finally {
      mp.restore();
    }

    const pay = await api("POST", `/courses/fees/${feeId}/pay`, {
      token: tokens.cursos,
      body: { paymentMethod: "efectivo" },
    });
    assert.equal(pay.status, 200);
    const twice = await api("POST", `/courses/fees/${feeId}/pay`, {
      token: tokens.cursos,
      body: { paymentMethod: "efectivo" },
    });
    assert.equal(twice.status, 409);
    const [[charge]] = await pool.query(
      "SELECT status FROM charges WHERE kind = 'course' AND reference_id = ?",
      [feeId],
    );
    assert.equal(
      charge.status,
      "cancelado",
      "el cobro online pendiente se cancela",
    );
  },
);

test(
  "cursos: baja libera cupo, pasar de lista de espera y asistencia",
  opts,
  async () => {
    const list = (
      await api("GET", `/courses/${courseId}/enrollments`, {
        token: tokens.cursos,
      })
    ).data.data;
    const activo = list.find((e) => e.status === "activo");
    const espera = list.find((e) => e.status === "lista_espera");

    assert.equal(
      (
        await api("PATCH", `/courses/enrollments/${espera.id}/status`, {
          token: tokens.cursos,
          body: { status: "activo" },
        })
      ).status,
      409,
    );
    await api("PATCH", `/courses/enrollments/${activo.id}/status`, {
      token: tokens.cursos,
      body: { status: "baja" },
    });
    assert.equal(
      (
        await api("PATCH", `/courses/enrollments/${espera.id}/status`, {
          token: tokens.cursos,
          body: { status: "activo" },
        })
      ).status,
      200,
    );

    const save = await api("PUT", `/courses/${courseId}/attendance`, {
      token: tokens.cursos,
      body: {
        date: today,
        entries: [
          { enrollmentId: espera.id, present: true },
          { enrollmentId: 999999, present: true },
        ],
      },
    });
    assert.equal(save.data.data.saved, 1, "ignora alumnos de otro curso");
    const att = await api(
      "GET",
      `/courses/${courseId}/attendance?date=${today}`,
      { token: tokens.cursos },
    );
    assert.equal(
      att.data.data.find((a) => a.enrollment_id === espera.id).present,
      true,
    );

    const summary = await api("GET", `/courses/summary?period=${period}`, {
      token: tokens.cursos,
    });
    assert.ok(summary.data.data.find((s) => s.id === courseId));
  },
);

test(
  "carnet digital: enlace privado, estado real y regeneración",
  opts,
  async () => {
    const [[m]] = await pool.query(
      "SELECT idmembers FROM members WHERE dni = '80000001'",
    );
    assert.equal(
      (
        await api("POST", `/card/members/${m.idmembers}/link`, {
          token: tokens.tienda,
        })
      ).status,
      403,
    );
    const link = await api("POST", `/card/members/${m.idmembers}/link`, {
      token: tokens.admin,
    });
    const token = link.data.data.url.split("/carnet/")[1];
    assert.match(token, /^[A-Za-z0-9_-]{24}$/);

    const card = await api("GET", `/card/${token}`);
    assert.equal(card.data.data.isUpToDate, true);
    assert.equal(card.data.data.familyCount, 1);
    assert.equal(card.data.data.dni, undefined, "no expone el DNI");

    await pool.query("UPDATE members SET paid_until = ? WHERE idmembers = ?", [
      plusDays(-5),
      m.idmembers,
    ]);
    assert.equal(
      (await api("GET", `/card/${token}`)).data.data.isUpToDate,
      false,
    );

    const again = await api("POST", `/card/members/${m.idmembers}/link`, {
      token: tokens.admin,
      body: { regenerate: true },
    });
    assert.notEqual(again.data.data.url, link.data.data.url);
    assert.equal(
      (await api("GET", `/card/${token}`)).status,
      404,
      "el enlace viejo deja de funcionar",
    );
  },
);

test(
  "pileta: su personal gestiona colonia y cursos; los profesores solo cursos",
  opts,
  async () => {
    const pileta = await login("t-pileta@test.local");
    assert.equal(
      (await api("GET", "/camp-registrations", { token: pileta })).status,
      200,
    );
    assert.equal((await api("GET", "/courses", { token: pileta })).status, 200);
    assert.equal(
      (await api("GET", "/camp-registrations", { token: tokens.cursos }))
        .status,
      403,
    );
    assert.equal(
      (await api("GET", "/pool/passes", { token: tokens.cursos })).status,
      403,
    );

    // Inscripción a colonia hecha por el personal de pileta: queda confirmada.
    const r = await api("POST", "/camp-registrations", {
      token: pileta,
      body: {
        minorFullName: "TEST Pileta Staff",
        minorBirthDate: "2018-05-10",
        guardianName: "Adulto",
        guardianPhone: "3435000000",
        shift: "tarde",
      },
    });
    assert.equal(r.status, 201);
    assert.equal(r.data.data.status, "confirmado");
    await pool.query(
      "DELETE FROM camp_registrations WHERE minor_full_name = 'TEST Pileta Staff'",
    );
  },
);

test(
  "cursos: el pago online vuelve a la sección Pileta > Cursos",
  opts,
  async () => {
    const created = await api("POST", "/courses", {
      token: tokens.cursos,
      body: {
        name: "TEST Retorno",
        discipline: "Natación",
        capacity: 5,
        monthly_fee: 1000,
        member_monthly_fee: 800,
      },
    });
    const mp = mockMercadoPago();
    try {
      const res = await api("POST", `/courses/${created.data.data.id}/enroll`, {
        body: student({ dni: "80000099" }),
      });
      assert.equal(res.status, 201);
      assert.equal(mp.created.length, 1);
      assert.match(
        mp.created[0].back_urls.success,
        /\/pileta\/cursos\?mp=retorno$/,
      );
    } finally {
      mp.restore();
    }
  },
);
