import api from "./api.js";

// Público
export const quotePass = async (tipo, dni) => {
  const { data } = await api.get("/pool/quote", { params: { tipo, dni } });
  return data.data;
};

export const buyPass = async (payload) => {
  const { data } = await api.post("/pool/buy", payload);
  return data.data;
};

// Personal de pileta
export const sellPass = async (payload) => {
  const { data } = await api.post("/pool/sell", payload);
  return data.data;
};

export const checkInPass = async (identifier) => {
  const { data } = await api.post("/pool/checkin", { identifier });
  return data.data;
};

export const listPasses = async (params = {}) => {
  const { data } = await api.get("/pool/passes", { params });
  return data.data;
};

export const annulPass = async (id) => {
  const { data } = await api.patch(`/pool/passes/${id}/annul`);
  return data;
};

export const getPoolSummary = async (date) => {
  const { data } = await api.get("/pool/summary", {
    params: date ? { date } : {},
  });
  return data.data;
};
