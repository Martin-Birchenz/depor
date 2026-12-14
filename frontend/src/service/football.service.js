import api from "./api";

export const getFootballPlayers = async (params = {}) => {
  const res = await api.get("/football/players", { params });
  return res.data.data || res.data;
};

export const createFootballPlayer = async (data) => {
  const res = await api.post("/football/players", data);
  return res.data;
};

export const updateFootballPlayer = async (id, data) => {
  const res = await api.put(`/football/players/${id}`, data);
  return res.data;
};

export const deleteFootballPlayer = async (id) => {
  const res = await api.delete(`/football/players/${id}`);
  return res.data;
};

export const getFootballExpenses = async () => {
  const res = await api.get("/football/expenses");
  return res.data.data || res.data;
};

export const createFootballExpense = async (data) => {
  const res = await api.post("/football/expenses", data);
  return res.data;
};

export const closeFootballExpenses = async () => {
  const res = await api.post("/football/expenses/close");
  return res.data;
};

export const getFootballTournaments = async () => {
  const { data } = await api.get("/football/tournaments");
  return data;
};

export const createFootballTournament = async (tournamentData) => {
  const { data } = await api.post("/football/tournaments", tournamentData);
  return data;
};

export const deleteFootballTournament = async (id) => {
  const { data } = await api.delete(`/football/tournaments/${id}`);
  return data;
};

export const addPlayerToFootballTournament = async (tournamentId, payload) => {
  const { data } = await api.post(
    `/football/tournaments/${tournamentId}/players`,
    payload,
  );
  return data;
};

export const removePlayerFromFootballTournament = async (
  tournamentId,
  playerId,
) => {
  const { data } = await api.delete(
    `/football/tournaments/${tournamentId}/players/${playerId}`,
  );
  return data;
};

export const updateFootballInsurance = async (id, payload) => {
  const { data } = await api.patch(
    `/football/players/${id}/insurance`,
    payload,
  );
  return data;
};

// Pases
export const getFootballTransfers = async (params = {}) => {
  const { data } = await api.get("/football/transfers", { params });
  return data.data || [];
};

export const createFootballTransfer = async (payload) => {
  const { data } = await api.post("/football/transfers", payload);
  return data;
};

export const updateFootballTransfer = async (id, payload) => {
  const { data } = await api.patch(`/football/transfers/${id}`, payload);
  return data;
};

export const deleteFootballTransfer = async (id) => {
  const { data } = await api.delete(`/football/transfers/${id}`);
  return data;
};

// Listas por torneo
export const updateFootballTournament = async (id, payload) => {
  const { data } = await api.put(`/football/tournaments/${id}`, payload);
  return data;
};

export const addAvailablePlayersToTournament = async (tournamentId) => {
  const { data } = await api.post(
    `/football/tournaments/${tournamentId}/players/available`,
  );
  return data;
};

export const setTournamentJersey = async (
  tournamentId,
  playerId,
  jerseyNumber,
) => {
  const { data } = await api.patch(
    `/football/tournaments/${tournamentId}/players/${playerId}`,
    { jerseyNumber },
  );
  return data;
};
