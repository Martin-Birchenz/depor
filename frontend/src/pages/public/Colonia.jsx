import { useEffect, useState } from "react";
import { hasWhatsApp, whatsappLink } from "../../config/club";
import {
  registerCampParticipant,
  getCampAvailability,
} from "../../service/camp.service";
import { getPublicSettings } from "../../service/settings.service";
import { quotePass, buyPass } from "../../service/pool.service";
import { useMercadoPagoReturn } from "../../hooks/useMercadoPagoReturn";
import PassCard from "../../components/public/PassCard";

const money = (n) => `$${Number(n || 0).toLocaleString("es-AR")}`;
const formatDate = (value) =>
  value ? value.split("-").reverse().join("/") : "";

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

const errorText = (error, fallback) =>
  error.response?.data?.errors?.map((e) => e.message).join(", ") ||
  error.response?.data?.message ||
  fallback;

function ReturnBanner({ state, onClose }) {
  if (!state) return null;
  if (state.phase === "confirming") {
    return (
      <div className="alert alert-info">
        Confirmando tu pago con Mercado Pago...
      </div>
    );
  }
  if (state.phase === "approved" && state.charge?.pass) {
    return (
      <div className="mb-4">
        <div className="alert alert-success text-center">
          ¡Pago acreditado! Este es tu abono de pileta.
        </div>
        <PassCard pass={state.charge.pass} />
        <div className="text-center mt-3">
          <button type="button" className="btn btn-link" onClick={onClose}>
            Cerrar
          </button>
        </div>
      </div>
    );
  }
  if (state.phase === "approved") {
    return (
      <div className="alert alert-success">
        ¡Pago acreditado!{" "}
        {state.charge?.camp
          ? `La vacante de ${state.charge.camp.minorFullName} en la colonia quedó confirmada.`
          : ""}
      </div>
    );
  }
  if (state.phase === "pending") {
    return (
      <div className="alert alert-warning">
        Tu pago quedó pendiente en Mercado Pago. Apenas se apruebe se acredita
        solo.
      </div>
    );
  }
  if (state.phase === "unconfirmed") {
    return (
      <div className="alert alert-warning">
        El pago se hizo, pero todavía no pudimos confirmarlo. Se acreditará
        solo; si no, acercate al club con el número de operación.
      </div>
    );
  }
  return (
    <div className="alert alert-danger">
      El pago no se completó o fue rechazado. Podés intentarlo de nuevo.
    </div>
  );
}

function BuyPassModal({ abono, onClose }) {
  const [form, setForm] = useState({
    dni: "",
    fullName: "",
    phone: "",
    email: "",
  });
  const [quote, setQuote] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  // Precio según DNI (socio al día o no), con una pequeña espera al tipear.
  useEffect(() => {
    const dni = form.dni.replace(/\D/g, "");
    if (dni.length < 7) return undefined;
    const t = setTimeout(() => {
      quotePass(abono.tipo, dni)
        .then(setQuote)
        .catch(() => setQuote(null));
    }, 400);
    return () => clearTimeout(t);
  }, [form.dni, abono.tipo]);

  const visibleQuote = form.dni.replace(/\D/g, "").length >= 7 ? quote : null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const result = await buyPass({ tipo: abono.tipo, ...form });
      if (result.checkoutUrl) {
        window.location.href = result.checkoutUrl;
        return;
      }
      setError(
        "No se pudo iniciar el pago. Probá de nuevo o comprá en la pileta.",
      );
    } catch (err) {
      setError(errorText(err, "No se pudo iniciar la compra."));
    }
    setLoading(false);
  };

  return (
    <div
      className="modal fade show d-block"
      tabIndex="-1"
      role="dialog"
      aria-modal="true"
      aria-labelledby="buy-pass-title"
      style={{ backgroundColor: "rgba(0,0,0,0.6)" }}
    >
      <div className="modal-dialog modal-dialog-centered">
        <form className="modal-content border-0 shadow" onSubmit={handleSubmit}>
          <div className="modal-header bg-black text-white">
            <h5 className="modal-title fw-bold" id="buy-pass-title">
              {abono.nombre}
            </h5>
            <button
              type="button"
              className="btn-close btn-close-white"
              aria-label="Cerrar"
              onClick={onClose}
            />
          </div>
          <div className="modal-body p-4">
            <label className="form-label small fw-bold" htmlFor="buy-dni">
              DNI de quien va a usar el abono *
            </label>
            <input
              id="buy-dni"
              className="form-control mb-2"
              inputMode="numeric"
              required
              value={form.dni}
              onChange={(e) => setForm({ ...form, dni: e.target.value })}
            />
            {visibleQuote && (
              <div
                className={`small mb-3 ${visibleQuote.isMember ? "text-success" : "text-muted"}`}
              >
                {visibleQuote.isMember
                  ? `Socio/a al día: precio de socio ${money(visibleQuote.price)}`
                  : visibleQuote.memberWithDebt
                    ? `Figurás como socio/a pero con la cuota vencida: ${money(visibleQuote.price)}. Si te ponés al día pagás precio de socio.`
                    : `Precio: ${money(visibleQuote.price)}`}
              </div>
            )}
            <label className="form-label small fw-bold" htmlFor="buy-name">
              Nombre y apellido *
            </label>
            <input
              id="buy-name"
              className="form-control mb-3"
              required
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
            />
            <div className="row g-2">
              <div className="col-6">
                <label className="form-label small fw-bold" htmlFor="buy-phone">
                  Teléfono *
                </label>
                <input
                  id="buy-phone"
                  type="tel"
                  className="form-control"
                  required
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                />
              </div>
              <div className="col-6">
                <label className="form-label small fw-bold" htmlFor="buy-email">
                  Email
                </label>
                <input
                  id="buy-email"
                  type="email"
                  className="form-control"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </div>
            </div>
            {error && (
              <div className="alert alert-danger small mt-3 mb-0">{error}</div>
            )}
          </div>
          <div className="modal-footer">
            <button
              type="submit"
              className="btn btn-dark fw-bold w-100 py-2"
              disabled={loading}
            >
              {loading
                ? "Redirigiendo a Mercado Pago..."
                : `Pagar ${visibleQuote ? money(visibleQuote.price) : ""} con Mercado Pago`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function Colonia({ initialTab = "colonia" }) {
  const [activeTab, setActiveTab] = useState(initialTab);
  const [config, setConfig] = useState(null);
  const [availability, setAvailability] = useState([]);
  const [configError, setConfigError] = useState(false);
  const [formData, setFormData] = useState(EMPTY_CAMP_FORM);
  const [loading, setLoading] = useState(false);
  const [successMessage, setSuccessMessage] = useState(null);
  const [errorMessage, setErrorMessage] = useState(null);
  const [buying, setBuying] = useState(null);
  const [mpReturn, setMpReturn] = useMercadoPagoReturn();

  useEffect(() => {
    Promise.all([getPublicSettings(), getCampAvailability()])
      .then(([settings, avail]) => {
        setConfig(settings);
        setAvailability(avail || []);
      })
      .catch(() => setConfigError(true));
  }, []);

  const camp = config?.colonia;
  const pileta = config?.pileta;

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
        window.location.href = result.checkoutUrl;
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
    <div className="py-5 bg-light min-vh-100">
      <div className="container text-center mb-4">
        <h1 className="section-title mb-2">Temporada de Pileta</h1>
        <p className="lead text-muted mx-auto" style={{ maxWidth: "650px" }}>
          Colonia infantil y pileta libre en el predio del club.
        </p>

        <div
          className="d-flex justify-content-center gap-2 mt-4 flex-wrap"
          role="tablist"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "colonia"}
            className={`btn px-4 py-2 fw-bold ${activeTab === "colonia" ? "btn-dark" : "btn-outline-dark"}`}
            onClick={() => setActiveTab("colonia")}
          >
            Colonia infantil
            {camp ? ` (${camp.edad_minima} a ${camp.edad_maxima} años)` : ""}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "libre"}
            className={`btn px-4 py-2 fw-bold ${activeTab === "libre" ? "btn-dark" : "btn-outline-dark"}`}
            onClick={() => setActiveTab("libre")}
          >
            Pileta libre
          </button>
        </div>
      </div>

      <div className="container" style={{ maxWidth: "950px" }}>
        <ReturnBanner state={mpReturn} onClose={() => setMpReturn(null)} />

        {configError && (
          <div className="alert alert-light border text-center">
            No pudimos cargar precios y cupos en este momento. Probá más tarde o
            consultá en el club.
          </div>
        )}

        {activeTab === "libre" ? (
          <div className="mt-2">
            {pileta && (
              <p className="text-center text-muted mb-4">
                Temporada del {formatDate(pileta.temporada_inicio)} al{" "}
                {formatDate(pileta.temporada_fin)} · {pileta.horario}
              </p>
            )}

            {pileta && !pileta.precios_confirmados && (
              <div className="alert alert-warning text-center">
                Los precios de la temporada se publican en breve. Consultá en el
                club.
              </div>
            )}

            {pileta?.precios_confirmados && (
              <div className="row g-3">
                {pileta.abonos.map((a) => (
                  <div className="col-12 col-sm-6 col-lg-3" key={a.tipo}>
                    <div className="card h-100 border-0 shadow-sm p-3">
                      <h3 className="h6 fw-bold mb-1">{a.nombre}</h3>
                      <p className="small text-muted mb-3">
                        {a.entradas
                          ? `${a.entradas} entrada${a.entradas > 1 ? "s" : ""}`
                          : "Ingreso libre"}
                        {a.dias_validez
                          ? ` · ${a.dias_validez} días`
                          : " · toda la temporada"}
                      </p>
                      <div className="d-flex justify-content-between small">
                        <span>Socio</span>
                        <strong className="text-success">
                          {money(a.precio_socio)}
                        </strong>
                      </div>
                      <div className="d-flex justify-content-between small mb-3">
                        <span>No socio</span>
                        <strong>{money(a.precio_no_socio)}</strong>
                      </div>
                      {pileta.venta_online && config.pagos_online ? (
                        <button
                          type="button"
                          className="btn btn-dark btn-sm fw-bold mt-auto"
                          onClick={() => setBuying(a)}
                        >
                          Comprar online
                        </button>
                      ) : (
                        <p className="small fw-bold mt-auto mb-0">
                          Venta en la pileta
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="card border-0 shadow-sm p-4 mt-4">
              <h3 className="h6 fw-bold">¿Cómo funciona?</h3>
              <ol className="small mb-0">
                <li>
                  Elegí tu abono e ingresá tu DNI: si sos socio/a al día (o
                  integrante de un grupo familiar al día) se aplica el precio de
                  socio solo.
                </li>
                <li>
                  {config?.pagos_online
                    ? "Pagás con Mercado Pago y recibís tu abono con un código QR."
                    : "Lo pagás en la pileta y recibís tu abono con un código QR."}
                </li>
                <li>En la entrada mostrás el QR o decís tu DNI.</li>
              </ol>
              {hasWhatsApp && (
                <a
                  className="btn btn-outline-dark btn-sm mt-3 align-self-start"
                  href={whatsappLink(
                    "Hola! Quería consultar por la pileta libre en el club",
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Consultas por WhatsApp
                </a>
              )}
            </div>
          </div>
        ) : (
          <div className="row g-4 mt-2">
            <div className="col-12 col-md-5">
              <div className="card h-100 bg-black text-white p-4 border-0 shadow">
                <h2 className="socios-title h3 mb-4 border-bottom border-secondary pb-2">
                  Colonia de Verano
                </h2>
                {camp ? (
                  <ul className="list-unstyled d-flex flex-column gap-3 small">
                    <li>
                      <strong>Período:</strong> {formatDate(camp.fecha_inicio)}{" "}
                      al {formatDate(camp.fecha_fin)}.
                    </li>
                    {camp.turnos.map((t) => {
                      const info = shiftInfo(t.clave);
                      return (
                        <li key={t.clave}>
                          <strong>{t.nombre}:</strong> {t.horario}.{" "}
                          {info && (
                            <span
                              className={
                                info.disponibles > 0
                                  ? "text-success"
                                  : "text-warning"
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
                      <strong>Actividades:</strong> clases de natación diarias,
                      juegos recreativos, talleres y campamento.
                    </li>
                  </ul>
                ) : (
                  <p className="small text-white-50">Cargando información...</p>
                )}
                <div className="mt-auto pt-3 border-top border-secondary text-white-50 small">
                  El precio de socio se aplica si el chico/a o el adulto
                  responsable figuran como socios con la cuota al día.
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
                  <div className="alert alert-danger small mb-4">
                    {errorMessage}
                  </div>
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
                        <label
                          className="form-label fw-bold small"
                          htmlFor="c-first"
                        >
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
                        <label
                          className="form-label fw-bold small"
                          htmlFor="c-last"
                        >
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
                        <label
                          className="form-label fw-bold small"
                          htmlFor="c-dni"
                        >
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
                        <label
                          className="form-label fw-bold small"
                          htmlFor="c-birth"
                        >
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
                      <label
                        className="form-label fw-bold small"
                        htmlFor="c-shift"
                      >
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
                        <label
                          className="form-label fw-bold small"
                          htmlFor="c-tutor"
                        >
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
                        <label
                          className="form-label fw-bold small"
                          htmlFor="c-phone"
                        >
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
                        <label
                          className="form-label fw-bold small"
                          htmlFor="c-email"
                        >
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
                      <label
                        className="form-label fw-bold small"
                        htmlFor="c-medical"
                      >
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
        )}
      </div>

      {buying && (
        <BuyPassModal abono={buying} onClose={() => setBuying(null)} />
      )}
    </div>
  );
}
