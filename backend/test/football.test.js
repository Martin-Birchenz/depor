// Integración de fútbol: pases separados del plantel y listas por torneo.
// Ejecutar con: RUN_DB_TESTS=1 node --test test/football.test.js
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

async function api(method, path, { token = tokens.futbol, body } = {}) {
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
    token: null,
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

async function cleanup() {
  await pool.query("DELETE FROM football_tournaments WHERE name LIKE 'TEST %'");
  await pool.query("DELETE FROM football_players WHERE dni LIKE '7000%'");
}

const ids = {};
const player = (n, extra = {}) => ({
  firstName: `Jugador${n}`,
  lastName: `Prueba${n}`,
  dni: `7000000${n}`,
  division: "primera",
  insuranceStatus: "activo",
  ...extra,
});
const playersById = async () => {
  const { data } = await api("GET", "/football/players");
  return new Map(data.data.map((p) => [p.id, p]));
};

test.before(async () => {
  if (!enabled) return;
  pool = require("../src/config/db.js");
  const { runMigrations } = require("../src/config/migrations.js");
  await runMigrations(pool, () => {});
  const app = require("../src/app.js");
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  base = `http://127.0.0.1:${server.address().port}/api`;
  await cleanup();
  for (const r of ["futbol", "tienda"])
    tokens[r] = await login(`t-${r}@test.local`);
});

test.after(async () => {
  if (!enabled) return;
  await cleanup();
  server?.close();
  await pool.end();
});

test(
  "fútbol: alta de plantel con pase y habilitación calculada",
  opts,
  async () => {
    const forbidden = await api("GET", "/football/players", {
      token: tokens.tienda,
    });
    assert.equal(forbidden.status, 403);

    const bad = await api("POST", "/football/players", {
      body: { firstName: "", dni: "1" },
    });
    assert.equal(bad.status, 400);

    const cases = [
      [
        "fichado",
        player(1, { initialPass: { type: "fichaje", status: "aprobado" } }),
      ],
      [
        "tramite",
        player(2, { initialPass: { type: "fichaje", status: "en_tramite" } }),
      ],
      [
        "prestamoCorto",
        player(3, {
          insuranceStatus: "pendiente_alta",
          initialPass: {
            type: "prestamo_entrante",
            otherClub: "Club Vecino",
            endDate: plusDays(20),
            status: "aprobado",
          },
        }),
      ],
      [
        "sub23",
        player(4, {
          division: "sub23",
          initialPass: { type: "fichaje", status: "aprobado" },
        }),
      ],
      ["sinPase", player(5, { initialPass: { type: "ninguno" } })],
    ];
    for (const [key, body] of cases) {
      const res = await api("POST", "/football/players", { body });
      assert.equal(res.status, 201, JSON.stringify(res.data));
      ids[key] = res.data.data.id;
    }
    const dup = await api("POST", "/football/players", { body: player(1) });
    assert.equal(dup.status, 409);

    const map = await playersById();
    assert.equal(map.get(ids.fichado).pass_status.code, "habilitado");
    assert.equal(map.get(ids.tramite).pass_status.code, "en_tramite");
    assert.equal(map.get(ids.prestamoCorto).pass_status.code, "habilitado");
    assert.equal(map.get(ids.prestamoCorto).transfer_type, "prestamo");
    assert.equal(map.get(ids.prestamoCorto).insurance_ok, false);
    assert.equal(map.get(ids.sinPase).pass_status.code, "sin_pase");
  },
);

test(
  "fútbol: los pases se gestionan aparte y cambian la disponibilidad",
  opts,
  async () => {
    const noClub = await api("POST", "/football/transfers", {
      body: { playerId: ids.fichado, type: "prestamo_saliente" },
    });
    assert.equal(noClub.status, 400);

    // Aprobar el pase en trámite lo habilita.
    const list = await api(
      "GET",
      `/football/transfers?playerId=${ids.tramite}`,
    );
    assert.equal(list.data.data.length, 1);
    const approve = await api(
      "PATCH",
      `/football/transfers/${list.data.data[0].id}`,
      {
        body: { status: "aprobado" },
      },
    );
    assert.equal(approve.status, 200);

    // Cargar un pase para quien no tenía.
    const res = await api("POST", "/football/transfers", {
      body: { playerId: ids.sinPase, type: "fichaje", status: "aprobado" },
    });
    assert.equal(res.status, 201);

    // Prestar un fichado a otro club lo saca del plantel disponible.
    const lent = await api("POST", "/football/transfers", {
      body: {
        playerId: ids.sinPase,
        type: "prestamo_saliente",
        otherClub: "Club Lejano",
        endDate: plusDays(90),
        status: "aprobado",
      },
    });
    assert.equal(lent.status, 201);

    const map = await playersById();
    assert.equal(map.get(ids.tramite).pass_status.code, "habilitado");
    assert.equal(map.get(ids.sinPase).pass_status.code, "prestado");

    // Volvió antes: se finaliza el préstamo y queda habilitado de nuevo.
    await api("PATCH", `/football/transfers/${lent.data.data.id}`, {
      body: { status: "finalizado" },
    });
    assert.equal(
      (await playersById()).get(ids.sinPase).pass_status.code,
      "habilitado",
    );
    // Lo prestamos de nuevo para probar las listas.
    await api("PATCH", `/football/transfers/${lent.data.data.id}`, {
      body: { status: "aprobado" },
    });
  },
);

test(
  "fútbol: lista por torneo se arma solo con plantel disponible",
  opts,
  async () => {
    const create = await api("POST", "/football/tournaments", {
      body: {
        name: "TEST Liga Primera",
        season: "2027",
        maxPlayers: 3,
        division: "primera",
        startDate: today,
        endDate: plusDays(60),
      },
    });
    assert.equal(create.status, 201);
    const tid = create.data.id;

    // Un jugador prestado a otro club no se puede sumar.
    const lent = await api("POST", `/football/tournaments/${tid}/players`, {
      body: { playerId: ids.sinPase },
    });
    assert.equal(lent.status, 409);
    assert.match(lent.data.message, /no está habilitado/);

    const one = await api("POST", `/football/tournaments/${tid}/players`, {
      body: { playerId: ids.fichado, jerseyNumber: 9 },
    });
    assert.equal(one.status, 201);
    const repeatedJersey = await api(
      "POST",
      `/football/tournaments/${tid}/players`,
      {
        body: { playerId: ids.tramite, jerseyNumber: 9 },
      },
    );
    assert.equal(repeatedJersey.status, 409);

    // "Sumar plantel disponible": solo habilitados de Primera que no estén ya.
    const bulk = await api(
      "POST",
      `/football/tournaments/${tid}/players/available`,
    );
    assert.equal(bulk.status, 200);
    assert.equal(bulk.data.added, 2); // tramite (ya aprobado) y prestamoCorto
    assert.equal(bulk.data.leftOut.length, 0);

    const full = await api("POST", `/football/tournaments/${tid}/players`, {
      body: { playerId: ids.sub23 },
    });
    assert.equal(full.status, 409);

    const jersey = await api(
      "PATCH",
      `/football/tournaments/${tid}/players/${ids.tramite}`,
      { body: { jerseyNumber: 9 } },
    );
    assert.equal(jersey.status, 409);
    const jerseyOk = await api(
      "PATCH",
      `/football/tournaments/${tid}/players/${ids.tramite}`,
      { body: { jerseyNumber: 10 } },
    );
    assert.equal(jerseyOk.status, 200);

    const shrink = await api("PUT", `/football/tournaments/${tid}`, {
      body: { name: "TEST Liga Primera", maxPlayers: 2, division: "primera" },
    });
    assert.equal(shrink.status, 400);

    const { data } = await api("GET", "/football/tournaments");
    const t = data.find((x) => x.id === tid);
    assert.equal(t.players_count, 3);
    const loanPlayer = t.players.find((p) => p.player_id === ids.prestamoCorto);
    // Préstamo vence antes de que termine el torneo y seguro no activo.
    assert.equal(loanPlayer.warnings.length, 2);
    assert.equal(t.warnings_count, 1);

    // Si después lo prestamos a otro club, sigue en la lista pero con aviso.
    await api("POST", "/football/transfers", {
      body: {
        playerId: ids.fichado,
        type: "prestamo_saliente",
        otherClub: "Club X",
        status: "aprobado",
      },
    });
    const after = (await api("GET", "/football/tournaments")).data.find(
      (x) => x.id === tid,
    );
    const fichado = after.players.find((p) => p.player_id === ids.fichado);
    assert.match(fichado.warnings[0], /No habilitado/);
  },
);
