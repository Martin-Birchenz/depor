import api from "./api.js";

export const getMemberPayments = async (memberId) => {
  const { data } = await api.get(`/members/${memberId}/payments`);
  return data.data;
};

export const registerManualPayment = async (memberId, payment) => {
  const { data } = await api.post(`/members/${memberId}/payments`, payment);
  return data;
};

export const reconcileMercadoPagoPayment = async (paymentId) => {
  const { data } = await api.post("/payments/reconcile", { paymentId });
  return data;
};

export const listPayments = async (params = {}) => {
  const { data } = await api.get("/payments", { params });
  return data.data;
};
