// Fútbol: pases (registro propio por jugador), habilitación calculada a
// partir de los pases, y listas de buena fe por torneo que solo admiten
// jugadores habilitados.
const pool = require("../config/db.js");
const { todayAR, toDateStr } = require("../utils/dates.js");

function httpError(status, message) {
  const error = new Error(message);
  error.statusCode = status;
  return error;
}

const TYPE_LABELS = {
  fichaje: "Fichaje",
  prestamo_entrante: "Préstamo desde otro club",
  prestamo_saliente: "Préstamo a otro club",
  baja: "Baja / pase a otro club",
};

const fmt = (d) => (d ? d.split("-").reverse().join("/") : "");

/**
 * Estado del pase de un jugador a una fecha, según sus pases.
 * Devuelve { code, available, label, otherClub, until }.
 * - habilitado: fichaje aprobado, o préstamo desde otro club aprobado y vigente.
 * - prestado: tiene un préstamo a otro club aprobado y vigente.
 * - baja: se fue del club (baja aprobada).
 * - vencido: el préstamo con el que jugaba ya venció.
 * - en_tramite: hay un pase en trámite y ninguno vigente.
 * - sin_pase: no tiene pases cargados.
 */
function computePassStatus(transfers, today = todayAR()) {
  const approved = transfers.filter((t) => t.status === "aprobado");
  const started = (t) => !t.start_date || t.start_date <= today;
  const notEnded = (t) => !t.end_date || t.end_date >= today;

  const baja = approved.find((t) => t.type === "baja" && started(t));
  if (baja) {
    return {
      code: "baja",
      available: false,
      label: `Baja${baja.other_club ? ` (${baja.other_club})` : ""}`,
      otherClub: baja.other_club,
      until: null,
    };
  }

  const lent = approved.find(
    (t) => t.type === "prestamo_saliente" && started(t) && notEnded(t),
  );
  if (lent) {
    return {
      code: "prestado",
      available: false,
      label: `Prestado a ${lent.other_club || "otro club"}${lent.end_date ? ` hasta el ${fmt(lent.end_date)}` : ""}`,
      otherClub: lent.other_club,
      until: lent.end_date,
    };
  }

  const fichaje = approved.find((t) => t.type === "fichaje" && started(t));
  if (fichaje) {
    return {
      code: "habilitado",
      available: true,
      label: "Habilitado (fichado)",
      otherClub: null,
      until: null,
    };
  }

  const loans = approved
    .filter((t) => t.type === "prestamo_entrante" && started(t))
    .sort((a, b) =>
      String(b.end_date || "9999").localeCompare(String(a.end_date || "9999")),
    );
  const activeLoan = loans.find(notEnded);
  if (activeLoan) {
    return {
      code: "habilitado",
      available: true,
      label: `Habilitado (préstamo de ${activeLoan.other_club || "otro club"}${activeLoan.end_date ? ` hasta el ${fmt(activeLoan.end_date)}` : ""})`,
      otherClub: activeLoan.other_club,
      until: activeLoan.end_date,
    };
  }

  if (transfers.some((t) => t.status === "en_tramite")) {
    return {
      code: "en_tramite",
      available: false,
      label: "Pase en trámite",
      otherClub: null,
      until: null,
    };
  }

  if (loans.length) {
    return {
      code: "vencido",
      available: false,
      label: `Préstamo vencido el ${fmt(loans[0].end_date)}`,
      otherClub: loans[0].other_club,
      until: loans[0].end_date,
    };
  }

  return {
    code: "sin_pase",
    available: false,
    label: "Sin pase cargado",
    otherClub: null,
    until: null,
  };
}

function normalizeTransfer(t) {
  return {
    ...t,
    start_date: toDateStr(t.start_date),
    end_date: toDateStr(t.end_date),
    type_label: TYPE_LABELS[t.type] || t.type,
  };
}

async function transfersByPlayer(conn = pool) {
  const [rows] = await conn.query(
    "SELECT * FROM football_transfers ORDER BY COALESCE(start_date, DATE(created_at)) DESC, id DESC",
  );
  const map = new Map();
  for (const row of rows.map(normalizeTransfer)) {
    if (!map.has(row.player_id)) map.set(row.player_id, []);
    map.get(row.player_id).push(row);
  }
  return map;
}

// Mantiene las columnas de la ficha (usadas por listados y PDF) al día con
// el pase vigente.
async function syncPlayerCache(playerId, conn = pool) {
  const [rows] = await conn.query(
    "SELECT * FROM football_transfers WHERE player_id = ?",
    [playerId],
  );
  const status = computePassStatus(rows.map(normalizeTransfer));
  const isLoan = status.code === "habilitado" && status.otherClub;
  await conn.query(
    "UPDATE football_players SET transfer_type = ?, transfer_club = ?, loan_until = ? WHERE id = ?",
    [
      isLoan ? "prestamo" : "fichado",
      isLoan ? status.otherClub : null,
      isLoan ? status.until : null,
      playerId,
    ],
  );
}

function insuranceOk(player, onDate = todayAR()) {
  if (player.insurance_status !== "activo") return false;
  const until = toDateStr(player.insurance_valid_until);
  return !until || until >= onDate;
}

// ---------- Plantel ----------

async function listPlayers() {
  const [players] = await pool.query(
    "SELECT * FROM football_players ORDER BY last_name ASC, first_name ASC",
  );
  const transfers = await transfersByPlayer();
  return players.map((p) => {
    const list = transfers.get(p.id) || [];
    return {
      ...p,
      birth_date: toDateStr(p.birth_date),
      insurance_valid_until: toDateStr(p.insurance_valid_until),
      loan_until: toDateStr(p.loan_until),
      pass_status: computePassStatus(list),
      insurance_ok: insuranceOk(p),
      transfers_count: list.length,
    };
  });
}

const PLAYER_FIELDS = [
  "first_name",
  "last_name",
  "dni",
  "birth_date",
  "phone",
  "division",
  "insurance_status",
  "insurance_valid_until",
  "notes",
];

function playerValues(d) {
  return [
    d.firstName.trim(),
    d.lastName.trim(),
    String(d.dni).replace(/\D/g, ""),
    d.birthDate || null,
    d.phone || null,
    d.division,
    d.insuranceStatus,
    d.insuranceValidUntil || null,
    d.notes || null,
  ];
}

async function assertDniFree(dni, exceptId = null) {
  const [[dup]] = await pool.query(
    "SELECT id FROM football_players WHERE dni = ? AND id != ? LIMIT 1",
    [String(dni).replace(/\D/g, ""), exceptId || 0],
  );
  if (dup) throw httpError(409, "Ya hay un jugador del plantel con ese DNI");
}

async function createPlayer(data, userId = null) {
  await assertDniFree(data.dni);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [result] = await conn.query(
      `INSERT INTO football_players (${PLAYER_FIELDS.join(", ")}) VALUES (${PLAYER_FIELDS.map(() => "?").join(", ")})`,
      playerValues(data),
    );
    const playerId = result.insertId;
    const initial = data.initialPass;
    if (initial && initial.type !== "ninguno") {
      await insertTransfer(conn, {
        playerId,
        type: initial.type,
        otherClub: initial.otherClub,
        startDate: initial.startDate,
        endDate: initial.endDate,
        status: initial.status,
        notes: "Pase inicial al incorporarse al plantel",
        userId,
      });
    }
    await syncPlayerCache(playerId, conn);
    await conn.commit();
    return playerId;
  } catch (error) {
    await conn.rollback();
    if (error.code === "ER_DUP_ENTRY")
      throw httpError(409, "Ya hay un jugador con ese DNI");
    throw error;
  } finally {
    conn.release();
  }
}

async function updatePlayer(id, data) {
  await assertDniFree(data.dni, Number(id));
  const [result] = await pool.query(
    `UPDATE football_players SET ${PLAYER_FIELDS.map((f) => `${f} = ?`).join(", ")} WHERE id = ?`,
    [...playerValues(data), id],
  );
  if (!result.affectedRows) throw httpError(404, "Jugador no encontrado");
}

async function updateInsurance(id, { insuranceStatus, insuranceValidUntil }) {
  const [result] = await pool.query(
    `UPDATE football_players SET insurance_status = ?, insurance_valid_until = COALESCE(?, insurance_valid_until) WHERE id = ?`,
    [insuranceStatus, insuranceValidUntil || null, id],
  );
  if (!result.affectedRows) throw httpError(404, "Jugador no encontrado");
}

// ---------- Pases ----------

async function insertTransfer(conn, t) {
  if (
    ["prestamo_entrante", "prestamo_saliente", "baja"].includes(t.type) &&
    !t.otherClub
  ) {
    throw httpError(400, "Indicá el otro club del pase");
  }
  if (t.startDate && t.endDate && t.endDate < t.startDate) {
    throw httpError(400, "La fecha de fin es anterior a la de inicio");
  }
  const [result] = await conn.query(
    `INSERT INTO football_transfers (player_id, type, other_club, start_date, end_date, status, notes, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      t.playerId,
      t.type,
      t.otherClub || null,
      t.startDate || null,
      t.type === "fichaje" ? null : t.endDate || null,
      t.status || "en_tramite",
      t.notes || null,
      t.userId ?? null,
    ],
  );
  return result.insertId;
}

async function listTransfers({ playerId } = {}) {
  let query = `SELECT t.*, p.first_name, p.last_name, p.dni, p.division, u.name AS created_by_name
     FROM football_transfers t
     JOIN football_players p ON p.id = t.player_id
     LEFT JOIN users u ON u.idusers = t.created_by`;
  const params = [];
  if (playerId) {
    query += " WHERE t.player_id = ?";
    params.push(playerId);
  }
  query +=
    " ORDER BY FIELD(t.status, 'en_tramite', 'aprobado', 'finalizado', 'rechazado'), t.created_at DESC, t.id DESC";
  const [rows] = await pool.query(query, params);
  return rows.map(normalizeTransfer);
}

async function createTransfer(data, userId = null) {
  const [[player]] = await pool.query(
    "SELECT id FROM football_players WHERE id = ?",
    [data.playerId],
  );
  if (!player) throw httpError(404, "Jugador no encontrado");
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const id = await insertTransfer(conn, { ...data, userId });
    await syncPlayerCache(data.playerId, conn);
    await conn.commit();
    return id;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

async function updateTransfer(id, data) {
  const [[current]] = await pool.query(
    "SELECT * FROM football_transfers WHERE id = ?",
    [id],
  );
  if (!current) throw httpError(404, "Pase no encontrado");
  const merged = {
    status: data.status ?? current.status,
    otherClub:
      data.otherClub !== undefined ? data.otherClub : current.other_club,
    startDate:
      data.startDate !== undefined
        ? data.startDate
        : toDateStr(current.start_date),
    endDate:
      data.endDate !== undefined ? data.endDate : toDateStr(current.end_date),
    notes: data.notes !== undefined ? data.notes : current.notes,
  };
  if (merged.startDate && merged.endDate && merged.endDate < merged.startDate) {
    throw httpError(400, "La fecha de fin es anterior a la de inicio");
  }
  await pool.query(
    `UPDATE football_transfers SET status = ?, other_club = ?, start_date = ?, end_date = ?, notes = ? WHERE id = ?`,
    [
      merged.status,
      merged.otherClub || null,
      merged.startDate || null,
      current.type === "fichaje" ? null : merged.endDate || null,
      merged.notes || null,
      id,
    ],
  );
  await syncPlayerCache(current.player_id);
}

async function deleteTransfer(id) {
  const [[current]] = await pool.query(
    "SELECT player_id FROM football_transfers WHERE id = ?",
    [id],
  );
  if (!current) throw httpError(404, "Pase no encontrado");
  await pool.query("DELETE FROM football_transfers WHERE id = ?", [id]);
  await syncPlayerCache(current.player_id);
}

// ---------- Listas por torneo ----------

function tournamentWarnings(tournament, player, today = todayAR()) {
  const warnings = [];
  const status = player.pass_status;
  if (!status.available) warnings.push(`No habilitado: ${status.label}`);
  if (status.available && status.until) {
    const tEnd = toDateStr(tournament.end_date);
    if (tEnd && status.until < tEnd) {
      warnings.push(
        `El préstamo vence el ${fmt(status.until)}, antes de que termine el torneo`,
      );
    }
  }
  if (!insuranceOk(player, today)) warnings.push("Seguro social no activo");
  return warnings;
}

async function listTournaments() {
  const [tournaments] = await pool.query(
    "SELECT * FROM football_tournaments ORDER BY created_at DESC, id DESC",
  );
  const [assignments] = await pool.query(
    `SELECT tournament_id, player_id, jersey_number FROM football_tournament_players`,
  );
  const players = new Map((await listPlayers()).map((p) => [p.id, p]));
  return tournaments.map((t) => {
    const list = assignments
      .filter((a) => a.tournament_id === t.id && players.has(a.player_id))
      .map((a) => {
        const p = players.get(a.player_id);
        return {
          ...p,
          player_id: p.id,
          jersey_number: a.jersey_number,
          warnings: tournamentWarnings(t, p),
        };
      })
      .sort(
        (a, b) =>
          (a.jersey_number ?? 999) - (b.jersey_number ?? 999) ||
          a.last_name.localeCompare(b.last_name),
      );
    return {
      ...t,
      start_date: toDateStr(t.start_date),
      end_date: toDateStr(t.end_date),
      players: list,
      players_count: list.length,
      warnings_count: list.filter((p) => p.warnings.length).length,
    };
  });
}

async function saveTournament(data, id = null) {
  const values = [
    data.name.trim(),
    data.season || null,
    Number(data.maxPlayers) || 30,
    data.notes || null,
    data.division || "todas",
    data.startDate || null,
    data.endDate || null,
  ];
  if (data.startDate && data.endDate && data.endDate < data.startDate) {
    throw httpError(400, "La fecha de fin es anterior a la de inicio");
  }
  if (id) {
    const [[{ n }]] = await pool.query(
      "SELECT COUNT(*) AS n FROM football_tournament_players WHERE tournament_id = ?",
      [id],
    );
    if (Number(data.maxPlayers) < Number(n)) {
      throw httpError(
        400,
        `La lista ya tiene ${n} jugadores: el cupo no puede ser menor.`,
      );
    }
    const [result] = await pool.query(
      `UPDATE football_tournaments SET name = ?, season = ?, max_players = ?, notes = ?, division = ?, start_date = ?, end_date = ? WHERE id = ?`,
      [...values, id],
    );
    if (!result.affectedRows) throw httpError(404, "Torneo no encontrado");
    return id;
  }
  const [result] = await pool.query(
    `INSERT INTO football_tournaments (name, season, max_players, notes, division, start_date, end_date)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    values,
  );
  return result.insertId;
}

async function lockTournament(conn, tournamentId) {
  const [[tournament]] = await conn.query(
    "SELECT * FROM football_tournaments WHERE id = ? FOR UPDATE",
    [tournamentId],
  );
  if (!tournament) throw httpError(404, "Torneo no encontrado");
  return tournament;
}

async function playerWithStatus(conn, playerId) {
  const [[player]] = await conn.query(
    "SELECT * FROM football_players WHERE id = ?",
    [playerId],
  );
  if (!player) throw httpError(404, "Jugador no encontrado");
  const [transfers] = await conn.query(
    "SELECT * FROM football_transfers WHERE player_id = ?",
    [playerId],
  );
  return {
    ...player,
    pass_status: computePassStatus(transfers.map(normalizeTransfer)),
  };
}

/**
 * Suma un jugador a la lista: debe estar habilitado (pase vigente), no estar
 * ya en la lista, haber cupo y no repetir número de camiseta.
 */
async function addToTournament(tournamentId, playerId, jerseyNumber = null) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const tournament = await lockTournament(conn, tournamentId);
    const player = await playerWithStatus(conn, playerId);
    if (!player.pass_status.available) {
      throw httpError(
        409,
        `${player.last_name}, ${player.first_name} no está habilitado: ${player.pass_status.label}.`,
      );
    }
    const [rows] = await conn.query(
      "SELECT player_id, jersey_number FROM football_tournament_players WHERE tournament_id = ?",
      [tournamentId],
    );
    if (rows.some((r) => r.player_id === Number(playerId))) {
      throw httpError(409, "El jugador ya figura en esta lista");
    }
    if (rows.length >= tournament.max_players) {
      throw httpError(
        409,
        `Se alcanzó el cupo de ${tournament.max_players} jugadores de "${tournament.name}"`,
      );
    }
    if (
      jerseyNumber &&
      rows.some((r) => r.jersey_number === Number(jerseyNumber))
    ) {
      throw httpError(
        409,
        `La camiseta #${jerseyNumber} ya está asignada en esta lista`,
      );
    }
    await conn.query(
      "INSERT INTO football_tournament_players (tournament_id, player_id, jersey_number) VALUES (?, ?, ?)",
      [tournamentId, playerId, jerseyNumber ? Number(jerseyNumber) : null],
    );
    await conn.commit();
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

/**
 * Suma todo el plantel disponible (habilitados de la división del torneo que
 * todavía no están en la lista), hasta completar el cupo.
 */
async function addAvailableToTournament(tournamentId) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const tournament = await lockTournament(conn, tournamentId);
    const [rows] = await conn.query(
      "SELECT player_id FROM football_tournament_players WHERE tournament_id = ?",
      [tournamentId],
    );
    const inList = new Set(rows.map((r) => r.player_id));
    const players = (await listPlayers()).filter(
      (p) =>
        p.pass_status.available &&
        !inList.has(p.id) &&
        (tournament.division === "todas" || p.division === tournament.division),
    );
    const room = Math.max(0, tournament.max_players - inList.size);
    const toAdd = players.slice(0, room);
    for (const p of toAdd) {
      await conn.query(
        "INSERT INTO football_tournament_players (tournament_id, player_id) VALUES (?, ?)",
        [tournamentId, p.id],
      );
    }
    await conn.commit();
    return {
      added: toAdd.length,
      leftOut: players
        .slice(room)
        .map((p) => `${p.last_name}, ${p.first_name}`),
    };
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

async function setJersey(tournamentId, playerId, jerseyNumber) {
  if (jerseyNumber) {
    const [[taken]] = await pool.query(
      `SELECT player_id FROM football_tournament_players
       WHERE tournament_id = ? AND jersey_number = ? AND player_id != ?`,
      [tournamentId, jerseyNumber, playerId],
    );
    if (taken)
      throw httpError(
        409,
        `La camiseta #${jerseyNumber} ya está asignada en esta lista`,
      );
  }
  const [result] = await pool.query(
    "UPDATE football_tournament_players SET jersey_number = ? WHERE tournament_id = ? AND player_id = ?",
    [jerseyNumber || null, tournamentId, playerId],
  );
  if (!result.affectedRows)
    throw httpError(404, "El jugador no está en esta lista");
}

module.exports = {
  TYPE_LABELS,
  computePassStatus,
  listPlayers,
  createPlayer,
  updatePlayer,
  updateInsurance,
  listTransfers,
  createTransfer,
  updateTransfer,
  deleteTransfer,
  listTournaments,
  saveTournament,
  addToTournament,
  addAvailableToTournament,
  setJersey,
};
