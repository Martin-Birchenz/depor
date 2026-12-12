import api from "./api.js";

export const getCard = async (token) =>
  (await api.get(`/card/${token}`)).data.data;
export const getCardLink = async (memberId, regenerate = false) =>
  (await api.post(`/card/members/${memberId}/link`, { regenerate })).data.data;
