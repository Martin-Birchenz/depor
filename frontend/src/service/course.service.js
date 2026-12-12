import api from "./api.js";

// Público
export const getPublicCourses = async () =>
  (await api.get("/courses/public")).data.data;
export const enrollPublic = async (courseId, payload) =>
  (await api.post(`/courses/${courseId}/enroll`, payload)).data.data;
export const getPendingFees = async (dni) =>
  (await api.get("/courses/fees/pending", { params: { dni } })).data.data;
export const payFeeOnline = async (feeId, dni) =>
  (await api.post(`/courses/fees/${feeId}/checkout`, { dni })).data.data;

// Panel
export const getCourses = async (all = false) =>
  (await api.get("/courses", { params: all ? { all: "true" } : {} })).data.data;
export const createCourse = async (data) =>
  (await api.post("/courses", data)).data;
export const updateCourse = async (id, data) =>
  (await api.put(`/courses/${id}`, data)).data;
export const getEnrollments = async (courseId, period) =>
  (
    await api.get(`/courses/${courseId}/enrollments`, {
      params: period ? { period } : {},
    })
  ).data.data;
export const enrollFromPanel = async (courseId, payload) =>
  (await api.post(`/courses/${courseId}/enrollments`, payload)).data.data;
export const setEnrollmentStatus = async (id, status) =>
  (await api.patch(`/courses/enrollments/${id}/status`, { status })).data;
export const payFeeAtClub = async (feeId, paymentMethod) =>
  (await api.post(`/courses/fees/${feeId}/pay`, { paymentMethod })).data;
export const generateFees = async (period) =>
  (await api.post("/courses/fees/generate", period ? { period } : {})).data;
export const getCourseSummary = async (period) =>
  (await api.get("/courses/summary", { params: period ? { period } : {} })).data
    .data;
export const getAttendance = async (courseId, date) =>
  (await api.get(`/courses/${courseId}/attendance`, { params: { date } })).data
    .data;
export const saveAttendance = async (courseId, date, entries) =>
  (await api.put(`/courses/${courseId}/attendance`, { date, entries })).data;
