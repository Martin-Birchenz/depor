const pool = require("../config/db.js");
const footballRepository = require("../repositories/football.repository.js");
const footballService = require("../services/football.service.js");

class FootballController {
  // --- PLANTEL Y SEGURO SOCIAL ---
  // Cada jugador viene con su estado de pase calculado (pass_status) y si el
  // seguro está al día (insurance_ok).
  async getPlayers(req, res, next) {
    try {
      const data = await footballService.listPlayers();
      return res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async createPlayer(req, res, next) {
    try {
      const id = await footballService.createPlayer(req.body, req.user?.userId);
      return res.status(201).json({
        success: true,
        message: "Jugador agregado al plantel",
        data: { id },
      });
    } catch (error) {
      next(error);
    }
  }

  async updatePlayer(req, res, next) {
    try {
      await footballService.updatePlayer(req.params.id, req.body);
      return res.status(200).json({
        success: true,
        message: "Datos del jugador actualizados",
      });
    } catch (error) {
      next(error);
    }
  }

  async updateInsurance(req, res, next) {
    try {
      await footballService.updateInsurance(req.params.id, req.body);
      return res.json({ success: true, message: "Seguro actualizado" });
    } catch (error) {
      next(error);
    }
  }

  async deletePlayer(req, res, next) {
    try {
      const { id } = req.params;
      await pool.execute(`DELETE FROM football_players WHERE id = ?`, [id]);
      return res
        .status(200)
        .json({ success: true, message: "Jugador eliminado" });
    } catch (error) {
      next(error);
    }
  }

  // --- PASES ---
  async getTransfers(req, res, next) {
    try {
      const data = await footballService.listTransfers({
        playerId: req.query.playerId ? Number(req.query.playerId) : undefined,
      });
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async createTransfer(req, res, next) {
    try {
      const id = await footballService.createTransfer(
        req.body,
        req.user?.userId,
      );
      res
        .status(201)
        .json({ success: true, message: "Pase registrado", data: { id } });
    } catch (error) {
      next(error);
    }
  }

  async updateTransfer(req, res, next) {
    try {
      await footballService.updateTransfer(req.params.id, req.body);
      res.json({ success: true, message: "Pase actualizado" });
    } catch (error) {
      next(error);
    }
  }

  async deleteTransfer(req, res, next) {
    try {
      await footballService.deleteTransfer(req.params.id);
      res.json({ success: true, message: "Pase eliminado" });
    } catch (error) {
      next(error);
    }
  }

  // --- EGRESOS OPERATIVOS (POLICÍA, SEGURO, VIAJES, ETC.) ---
  async getExpenses(req, res, next) {
    try {
      const [rows] = await pool.execute(
        `SELECT * FROM football_expenses WHERE session_closed = 0 ORDER BY expense_date DESC, created_at DESC`,
      );
      return res.status(200).json({ success: true, data: rows });
    } catch (error) {
      next(error);
    }
  }

  async createExpense(req, res, next) {
    try {
      const { concept, category, amount, paymentMethod, expenseDate, notes } =
        req.body;
      const dateVal = expenseDate || new Date().toISOString().split("T")[0];

      const query = `
        INSERT INTO football_expenses (concept, category, amount, payment_method, expense_date, notes)
        VALUES (?, ?, ?, ?, ?, ?)
      `;
      const [result] = await pool.execute(query, [
        concept,
        category || "otros",
        Number(amount),
        paymentMethod || "efectivo",
        dateVal,
        notes || null,
      ]);

      return res.status(201).json({
        success: true,
        message: "Gasto operativo registrado",
        data: { id: result.insertId },
      });
    } catch (error) {
      next(error);
    }
  }

  async closeExpensesSession(req, res, next) {
    try {
      await pool.execute(
        `UPDATE football_expenses SET session_closed = 1 WHERE session_closed = 0`,
      );
      return res
        .status(200)
        .json({ success: true, message: "Gastos de jornada cerrados" });
    } catch (error) {
      next(error);
    }
  }

  // --- LISTAS POR TORNEO ---
  async getTournaments(req, res, next) {
    try {
      res.json(await footballService.listTournaments());
    } catch (err) {
      next(err);
    }
  }

  async createTournament(req, res, next) {
    try {
      const id = await footballService.saveTournament(req.body);
      res.status(201).json({ id, message: "Torneo creado" });
    } catch (err) {
      next(err);
    }
  }

  async updateTournament(req, res, next) {
    try {
      await footballService.saveTournament(req.body, Number(req.params.id));
      res.json({ message: "Torneo actualizado" });
    } catch (err) {
      next(err);
    }
  }

  async deleteTournament(req, res, next) {
    try {
      await footballRepository.deleteTournament(req.params.id);
      res.json({ message: "Torneo eliminado" });
    } catch (err) {
      next(err);
    }
  }

  async addPlayerToTournament(req, res, next) {
    try {
      await footballService.addToTournament(
        Number(req.params.id),
        req.body.playerId,
        req.body.jerseyNumber,
      );
      res.status(201).json({ message: "Jugador agregado a la lista" });
    } catch (err) {
      next(err);
    }
  }

  async addAvailableToTournament(req, res, next) {
    try {
      const result = await footballService.addAvailableToTournament(
        Number(req.params.id),
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  async setJersey(req, res, next) {
    try {
      await footballService.setJersey(
        Number(req.params.id),
        Number(req.params.playerId),
        req.body.jerseyNumber,
      );
      res.json({ message: "Camiseta actualizada" });
    } catch (err) {
      next(err);
    }
  }

  async removePlayerFromTournament(req, res, next) {
    try {
      await footballRepository.removePlayerFromTournament(
        req.params.id,
        req.params.playerId,
      );
      res.json({ message: "Jugador quitado de la lista" });
    } catch (err) {
      next(err);
    }
  }
}

module.exports = new FootballController();
