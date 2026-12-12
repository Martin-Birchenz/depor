import api from "./api.js";

export const getPublicSettings = async () => {
  const { data } = await api.get("/settings/public");
  return data.data;
};

export const getSettings = async () => {
  const { data } = await api.get("/settings");
  return data.data;
};

export const updateSettings = async (section, value) => {
  const { data } = await api.put(`/settings/${section}`, value);
  return data.data;
};
