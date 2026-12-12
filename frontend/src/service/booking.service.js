import api from "./api.js";

// Público
export const getAvailability = async (sport, date) => {
  const { data } = await api.get("/bookings/availability", {
    params: { sport, date },
  });
  return data.data;
};

export const quoteBooking = async (facilityId, dni) => {
  const { data } = await api.get("/bookings/quote", {
    params: { facilityId, dni },
  });
  return data.data;
};

export const createOnlineBooking = async (payload) => {
  const { data } = await api.post("/bookings", payload);
  return data.data;
};

// Panel
export const getAdminDay = async (sport, date) => {
  const { data } = await api.get("/bookings/admin/day", {
    params: { sport, date },
  });
  return data.data;
};

export const createAdminBooking = async (payload) => {
  const { data } = await api.post("/bookings/admin", payload);
  return data;
};

export const updateAdminBookingStatus = async (
  id,
  status,
  cancelSeries = false,
) => {
  const { data } = await api.patch(`/bookings/admin/${id}/status`, {
    status,
    cancelSeries,
  });
  return data;
};

export const updateAdminBookingPayment = async (id, paymentMethod) => {
  const { data } = await api.patch(`/bookings/admin/${id}/payment`, {
    paymentMethod,
  });
  return data;
};
