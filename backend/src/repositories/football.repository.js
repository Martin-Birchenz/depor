const pool = require("../config/db.js");

class FootballRepository {
  // ==================== JUGADORES (PLANTEL, SEGURO Y PASES) ====================

  async getAllPlayers() {
    const [rows] = await pool.query(
      `SELECT id, first_name, last_name, dni, birth_date, phone, division,
              transfer_type, transfer_club, loan_until,
              insurance_status, insurance_valid_until, notes, created_at
       FROM football_players
       ORDER BY last_name ASC, first_name ASC`,
    );
    return rows;
  }

  async createPlayer(data) {
    const firstName = data.firstName ?? data.first_name;
    const lastName = data.lastName ?? data.last_name;
    const birthDate = data.birthDate ?? data.birth_date ?? null;
    const transferType = data.transferType ?? data.transfer_type ?? "fichado";
    const transferClub =
      transferType === "prestamo"
        ? (data.transferClub ?? data.transfer_club ?? null)
        : null;
    const loanUntil =
      transferType === "prestamo"
        ? (data.loanUntil ?? data.loan_until ?? null)
        : null;
    const insuranceStatus =
      data.insuranceStatus ?? data.insurance_status ?? "pendiente_alta";
    const insuranceValidUntil =
      data.insuranceValidUntil ?? data.insurance_valid_until ?? null;

    const [result] = await pool.query(
      `INSERT INTO football_players
        (first_name, last_name, dni, birth_date, phone, division,
         transfer_type, transfer_club, loan_until,
         insurance_status, insurance_valid_until, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        String(firstName).trim(),
        String(lastName).trim(),
        String(data.dni).trim(),
        birthDate || null,
        data.phone || null,
        data.division || "primera",
        transferType,
        transferClub,
        loanUntil || null,
        insuranceStatus,
        insuranceValidUntil || null,
        data.notes || null,
      ],
    );

    return { id: result.insertId, ...data };
  }

  async updatePlayer(id, data) {
    const firstName = data.firstName ?? data.first_name;
    const lastName = data.lastName ?? data.last_name;
    const birthDate = data.birthDate ?? data.birth_date ?? null;
    const transferType = data.transferType ?? data.transfer_type ?? "fichado";
    const transferClub =
      transferType === "prestamo"
        ? (data.transferClub ?? data.transfer_club ?? null)
        : null;
    const loanUntil =
      transferType === "prestamo"
        ? (data.loanUntil ?? data.loan_until ?? null)
        : null;
    const insuranceStatus =
      data.insuranceStatus ?? data.insurance_status ?? "pendiente_alta";
    const insuranceValidUntil =
      data.insuranceValidUntil ?? data.insurance_valid_until ?? null;

    await pool.query(
      `UPDATE football_players
       SET first_name = ?,
           last_name = ?,
           dni = ?,
           birth_date = ?,
           phone = ?,
           division = ?,
           transfer_type = ?,
           transfer_club = ?,
           loan_until = ?,
           insurance_status = ?,
           insurance_valid_until = ?,
           notes = ?
       WHERE id = ?`,
      [
        String(firstName).trim(),
        String(lastName).trim(),
        String(data.dni).trim(),
        birthDate || null,
        data.phone || null,
        data.division || "primera",
        transferType,
        transferClub,
        loanUntil || null,
        insuranceStatus,
        insuranceValidUntil || null,
        data.notes || null,
        id,
      ],
    );

    return { id, ...data };
  }

  async deletePlayer(id) {
    await pool.query(`DELETE FROM football_players WHERE id = ?`, [id]);
  }

  // ==================== GASTOS OPERATIVOS DE FÚTBOL ====================

  async getAllExpenses() {
    const [rows] = await pool.query(
      `SELECT id, concept, category, amount, payment_method, expense_date, notes, created_at
       FROM football_expenses
       WHERE is_closed = 0 OR is_closed IS NULL
       ORDER BY expense_date DESC, id DESC`,
    );
    return rows;
  }

  async createExpense(data) {
    const paymentMethod =
      data.paymentMethod ?? data.payment_method ?? "efectivo";
    const expenseDate =
      data.expenseDate ??
      data.expense_date ??
      new Date().toISOString().split("T")[0];

    const [result] = await pool.query(
      `INSERT INTO football_expenses
        (concept, category, amount, payment_method, expense_date, notes, is_closed)
       VALUES (?, ?, ?, ?, ?, ?, 0)`,
      [
        String(data.concept).trim(),
        data.category || "otros",
        Number(data.amount),
        paymentMethod,
        expenseDate,
        data.notes || null,
      ],
    );

    return { id: result.insertId, ...data };
  }

  async closeExpenses() {
    await pool.query(
      `UPDATE football_expenses SET is_closed = 1 WHERE is_closed = 0 OR is_closed IS NULL`,
    );
  }

  // ==================== TORNEOS Y LISTAS POR CAMPEONATO ====================

  async getAllTournaments() {
    const [tournaments] = await pool.query(
      `SELECT t.*, COUNT(tp.player_id) AS players_count
       FROM football_tournaments t
       LEFT JOIN football_tournament_players tp ON tp.tournament_id = t.id
       GROUP BY t.id
       ORDER BY t.created_at DESC, t.id DESC`,
    );

    const [assignments] = await pool.query(
      `SELECT tp.tournament_id, tp.player_id, tp.jersey_number,
              p.first_name, p.last_name, p.dni, p.birth_date, p.division,
              p.transfer_type, p.transfer_club, p.loan_until, p.insurance_status
       FROM football_tournament_players tp
       INNER JOIN football_players p ON p.id = tp.player_id
       ORDER BY p.last_name ASC, p.first_name ASC`,
    );

    const byTournament = new Map();
    for (const row of assignments) {
      if (!byTournament.has(row.tournament_id)) {
        byTournament.set(row.tournament_id, []);
      }
      byTournament.get(row.tournament_id).push(row);
    }

    return tournaments.map((t) => ({
      ...t,
      players: byTournament.get(t.id) || [],
    }));
  }

  async createTournament({ name, season, maxPlayers, notes }) {
    const [result] = await pool.query(
      `INSERT INTO football_tournaments (name, season, max_players, notes)
       VALUES (?, ?, ?, ?)`,
      [name.trim(), season || null, Number(maxPlayers) || 30, notes || null],
    );

    return {
      id: result.insertId,
      name: name.trim(),
      season: season || null,
      max_players: Number(maxPlayers) || 30,
      notes: notes || null,
      players_count: 0,
      players: [],
    };
  }

  async deleteTournament(id) {
    await pool.query(`DELETE FROM football_tournaments WHERE id = ?`, [id]);
  }

  async addPlayerToTournament(tournamentId, playerId, jerseyNumber = null) {
    const [[tournament]] = await pool.query(
      `SELECT id, name, max_players FROM football_tournaments WHERE id = ?`,
      [tournamentId],
    );
    if (!tournament) {
      const err = new Error("Torneo no encontrado");
      err.statusCode = 404;
      throw err;
    }

    const [[existing]] = await pool.query(
      `SELECT id FROM football_tournament_players WHERE tournament_id = ? AND player_id = ?`,
      [tournamentId, playerId],
    );
    if (existing) {
      const err = new Error("El jugador ya figura en esta lista");
      err.statusCode = 409;
      throw err;
    }

    const [[{ total }]] = await pool.query(
      `SELECT COUNT(*) AS total FROM football_tournament_players WHERE tournament_id = ?`,
      [tournamentId],
    );
    if (Number(total) >= Number(tournament.max_players)) {
      const err = new Error(
        `Se alcanzó el cupo máximo de ${tournament.max_players} jugadores para "${tournament.name}"`,
      );
      err.statusCode = 400;
      throw err;
    }

    await pool.query(
      `INSERT INTO football_tournament_players (tournament_id, player_id, jersey_number)
       VALUES (?, ?, ?)`,
      [tournamentId, playerId, jerseyNumber ? Number(jerseyNumber) : null],
    );
  }

  async removePlayerFromTournament(tournamentId, playerId) {
    await pool.query(
      `DELETE FROM football_tournament_players WHERE tournament_id = ? AND player_id = ?`,
      [tournamentId, playerId],
    );
  }
}

module.exports = new FootballRepository();
