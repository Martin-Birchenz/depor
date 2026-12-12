import { useEffect, useState } from "react";
import {
  registerCampParticipant,
  getCampAvailability,
} from "../../../service/camp.service";

const money = (n) => `$${Number(n || 0).toLocaleString("es-AR")}`;
const formatDate = (value) =>
  value ? value.split("-").reverse().join("/") : "";

const errorText = (error, fallback) =>
  error.response?.data?.errors?.map((e) => e.message).join(", ") ||
  error.response?.data?.message ||
  fallback;

const EMPTY_CAMP_FORM = {
  childFirstName: "",
  childLastName: "",
  childDni: "",
  birthDate: "",
  tutorName: "",
  tutorDni: "",
  tutorPhone: "",
  tutorEmail: "",
  shift: "mañana",
  medicalNotes: "",
};

export default function ColoniaSection({ config }) {
  const [availability, setAvailability] = useState([]);
  const [formData, setFormData] = useState(EMPTY_CAMP_FORM);
  const [loading, setLoading] = useState(false);
  const [successMessage, setSuccessMessage] = useState(null);
  const [errorMessage, setErrorMessage] = useState(null);

  useEffect(() => {
    getCampAvailability()
      .then((avail) => setAvailability(avail || []))
      .catch(() => setAvailability([]));
  }, []);

  const camp = config?.colonia;

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setSuccessMessage(null);
    setErrorMessage(null);

    const payload = {
      minorFullName:
        `${formData.childFirstName.trim()} ${formData.childLastName.trim()}`.trim(),
      minorBirthDate: formData.birthDate,
      guardianName: formData.tutorName.trim(),
      guardianPhone: formData.tutorPhone.trim(),
      guardianEmail: formData.tutorEmail.trim() || undefined,
      guardianDni: formData.tutorDni.trim() || undefined,
      dni: String(formData.childDni).trim() || undefined,
      shift: formData.shift,
      medicalNotes: formData.medicalNotes.trim() || undefined,
    };

    try {
      const result = await registerCampParticipant(payload);
      if (result.checkoutUrl) {
        window.location.assign(result.checkoutUrl);
        return;
      }
      setSuccessMessage(
        result.waitlisted
          ? "El turno elegido está completo: la inscripción quedó en lista de espera. Te avisamos si se libera una vacante."
          : `¡Inscripción registrada! ${
              result.amount
                ? `Importe: ${money(result.amount)}${result.isMember ? " (precio de socio)" : ""}. `
                : ""
            }La coordinación se comunicará para confirmar la vacante.`,
      );
      setFormData(EMPTY_CAMP_FORM);
      getCampAvailability()
        .then(setAvailability)
        .catch(() => {});
    } catch (error) {
      setErrorMessage(errorText(error, "Error al procesar la inscripción."));
    } finally {
      setLoading(false);
    }
  };

  const shiftInfo = (clave) => availability.find((t) => t.clave === clave);
  const campPayOnline =
    config?.pagos_online && camp?.pago_online && camp?.precios_confirmados;

  return (
    <div className="row g-4 mt-2">
      <div className="col-12 col-md-5">
        <div className="card bg-black text-white p-4 border-0 shadow">
          <h2 className="socios-title h3 mb-4 border-bottom border-secondary pb-2">
            Colonia de Verano
          </h2>
          {camp ? (
            <ul className="list-unstyled d-flex flex-column gap-3 small">
              <li>
                <strong>Período:</strong> {formatDate(camp.fecha_inicio)} al{" "}
                {formatDate(camp.fecha_fin)}.
              </li>
              {camp.turnos.map((t) => {
                const info = shiftInfo(t.clave);
                return (
                  <li key={t.clave}>
                    <strong>{t.nombre}:</strong> {t.horario}.{" "}
                    {info && (
                      <span
                        className={
                          info.disponibles > 0 ? "text-success" : "text-warning"
                        }
                      >
                        {info.disponibles > 0
                          ? `${info.disponibles} vacantes`
                          : "Completo (lista de espera)"}
                      </span>
                    )}
                  </li>
                );
              })}
              <li>
                <strong>Valor:</strong>{" "}
                {camp.precios_confirmados
                  ? `${money(camp.precio_socio)} socios · ${money(camp.precio_no_socio)} no socios`
                  : "a confirmar"}
              </li>
              <li>
                <strong>Actividades:</strong> clases de natación diarias, juegos
                recreativos, talleres y campamento.
              </li>
            </ul>
          ) : (
            <p className="small text-white-50">Cargando información...</p>
          )}
          <div className="mt-3 pt-3 border-top border-secondary text-white-50 small">
            El precio de socio se aplica si el chico/a o el adulto responsable
            figuran como socios con la cuota al día.
          </div>
        </div>
      </div>

      <div className="col-12 col-md-7">
        <div className="card bg-white p-4 p-md-5 border-0 shadow-sm">
          <h2 className="h3 fw-bold mb-4">Inscripción</h2>

          {successMessage && (
            <div className="alert alert-success small mb-4">
              {successMessage}
            </div>
          )}
          {errorMessage && (
            <div className="alert alert-danger small mb-4">{errorMessage}</div>
          )}

          {camp && !camp.inscripcion_abierta ? (
            <div className="alert alert-secondary mb-0">
              La inscripción online está cerrada. Consultá en el club.
            </div>
          ) : (
            <form onSubmit={handleSubmit}>
              <h3 className="h6 fw-bold text-dark border-bottom pb-2 mb-3">
                Datos del niño/a
              </h3>
              <div className="row g-3 mb-3">
                <div className="col-md-6">
                  <label className="form-label fw-bold small" htmlFor="c-first">
                    Nombre *
                  </label>
                  <input
                    id="c-first"
                    type="text"
                    name="childFirstName"
                    required
                    className="form-control"
                    value={formData.childFirstName}
                    onChange={handleChange}
                  />
                </div>
                <div className="col-md-6">
                  <label className="form-label fw-bold small" htmlFor="c-last">
                    Apellido *
                  </label>
                  <input
                    id="c-last"
                    type="text"
                    name="childLastName"
                    required
                    className="form-control"
                    value={formData.childLastName}
                    onChange={handleChange}
                  />
                </div>
              </div>
              <div className="row g-3 mb-3">
                <div className="col-md-6">
                  <label className="form-label fw-bold small" htmlFor="c-dni">
                    DNI *
                  </label>
                  <input
                    id="c-dni"
                    type="text"
                    inputMode="numeric"
                    name="childDni"
                    required
                    placeholder="Sin puntos"
                    className="form-control"
                    value={formData.childDni}
                    onChange={handleChange}
                  />
                </div>
                <div className="col-md-6">
                  <label className="form-label fw-bold small" htmlFor="c-birth">
                    Fecha de nacimiento *
                  </label>
                  <input
                    id="c-birth"
                    type="date"
                    name="birthDate"
                    required
                    className="form-control"
                    value={formData.birthDate}
                    onChange={handleChange}
                  />
                </div>
              </div>
              <div className="mb-4">
                <label className="form-label fw-bold small" htmlFor="c-shift">
                  Turno *
                </label>
                <select
                  id="c-shift"
                  name="shift"
                  className="form-select"
                  value={formData.shift}
                  onChange={handleChange}
                >
                  {(
                    camp?.turnos || [
                      { clave: "mañana", nombre: "Turno mañana" },
                      { clave: "tarde", nombre: "Turno tarde" },
                    ]
                  ).map((t) => {
                    const info = shiftInfo(t.clave);
                    return (
                      <option key={t.clave} value={t.clave}>
                        {t.nombre}
                        {t.horario ? ` (${t.horario})` : ""}
                        {info && info.disponibles === 0
                          ? " — completo, lista de espera"
                          : ""}
                      </option>
                    );
                  })}
                </select>
              </div>

              <h3 className="h6 fw-bold text-dark border-bottom pb-2 mb-3">
                Adulto responsable
              </h3>
              <div className="row g-3 mb-3">
                <div className="col-md-7">
                  <label className="form-label fw-bold small" htmlFor="c-tutor">
                    Nombre y apellido *
                  </label>
                  <input
                    id="c-tutor"
                    type="text"
                    name="tutorName"
                    required
                    className="form-control"
                    value={formData.tutorName}
                    onChange={handleChange}
                  />
                </div>
                <div className="col-md-5">
                  <label
                    className="form-label fw-bold small"
                    htmlFor="c-tutor-dni"
                  >
                    DNI
                  </label>
                  <input
                    id="c-tutor-dni"
                    type="text"
                    inputMode="numeric"
                    name="tutorDni"
                    placeholder="Para precio de socio"
                    className="form-control"
                    value={formData.tutorDni}
                    onChange={handleChange}
                  />
                </div>
              </div>
              <div className="row g-3 mb-3">
                <div className="col-md-6">
                  <label className="form-label fw-bold small" htmlFor="c-phone">
                    Teléfono / WhatsApp *
                  </label>
                  <input
                    id="c-phone"
                    type="tel"
                    name="tutorPhone"
                    required
                    placeholder="Ej: 3435123456"
                    className="form-control"
                    value={formData.tutorPhone}
                    onChange={handleChange}
                  />
                </div>
                <div className="col-md-6">
                  <label className="form-label fw-bold small" htmlFor="c-email">
                    Correo electrónico *
                  </label>
                  <input
                    id="c-email"
                    type="email"
                    name="tutorEmail"
                    required
                    className="form-control"
                    value={formData.tutorEmail}
                    onChange={handleChange}
                  />
                </div>
              </div>
              <div className="mb-4">
                <label className="form-label fw-bold small" htmlFor="c-medical">
                  Alergias o consideraciones médicas
                </label>
                <textarea
                  id="c-medical"
                  name="medicalNotes"
                  rows="2"
                  maxLength={255}
                  placeholder="Indicar si posee alguna alergia, medicación especial..."
                  className="form-control"
                  value={formData.medicalNotes}
                  onChange={handleChange}
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="btn btn-dark w-100 py-3 fw-bold btn-socio"
              >
                {loading
                  ? "Procesando..."
                  : campPayOnline
                    ? "Inscribir y pagar con Mercado Pago"
                    : "Enviar inscripción"}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
