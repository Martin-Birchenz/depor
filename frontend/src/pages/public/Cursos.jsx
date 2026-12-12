import { useEffect, useState } from "react";
import {
  getPublicCourses,
  enrollPublic,
  getPendingFees,
  payFeeOnline,
} from "../../service/course.service";
import { useMercadoPagoReturn } from "../../hooks/useMercadoPagoReturn";
import { getPublicSettings } from "../../service/settings.service";
import { money } from "../../utils/dates";

const MONTHS = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];
const periodLabel = (p) =>
  `${MONTHS[Number(p.slice(5, 7)) - 1]} ${p.slice(0, 4)}`;

const errorText = (err, fallback) =>
  err.response?.data?.errors?.map((e) => e.message).join(", ") ||
  err.response?.data?.message ||
  fallback;

const EMPTY = {
  studentName: "",
  dni: "",
  birthDate: "",
  guardianName: "",
  guardianDni: "",
  phone: "",
  email: "",
  medicalNotes: "",
};

function EnrollModal({ course, onClose, onDone }) {
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await enrollPublic(course.id, form);
      if (result.checkoutUrl) {
        window.location.assign(result.checkoutUrl);
        return;
      }
      onDone(result);
    } catch (err) {
      setError(errorText(err, "No se pudo completar la inscripción."));
      setBusy(false);
    }
  };

  return (
    <div
      className="modal fade show d-block"
      tabIndex="-1"
      role="dialog"
      aria-modal="true"
      aria-labelledby="enroll-title"
      style={{ backgroundColor: "rgba(0,0,0,0.6)" }}
    >
      <div className="modal-dialog modal-dialog-centered modal-dialog-scrollable">
        <form className="modal-content border-0 shadow" onSubmit={submit}>
          <div className="modal-header bg-black text-white">
            <h2 className="modal-title h5 fw-bold" id="enroll-title">
              Inscripción · {course.name}
            </h2>
            <button
              type="button"
              className="btn-close btn-close-white"
              aria-label="Cerrar"
              onClick={onClose}
            />
          </div>
          <div className="modal-body p-4">
            <div className="row g-3">
              <div className="col-12">
                <label className="form-label small fw-bold" htmlFor="en-name">
                  Nombre y apellido de quien cursa *
                </label>
                <input
                  id="en-name"
                  required
                  className="form-control"
                  value={form.studentName}
                  onChange={set("studentName")}
                />
              </div>
              <div className="col-6">
                <label className="form-label small fw-bold" htmlFor="en-dni">
                  DNI *
                </label>
                <input
                  id="en-dni"
                  required
                  inputMode="numeric"
                  className="form-control"
                  value={form.dni}
                  onChange={set("dni")}
                />
              </div>
              <div className="col-6">
                <label className="form-label small fw-bold" htmlFor="en-birth">
                  Fecha de nacimiento
                </label>
                <input
                  id="en-birth"
                  type="date"
                  className="form-control"
                  value={form.birthDate}
                  onChange={set("birthDate")}
                />
              </div>
              <div className="col-7">
                <label
                  className="form-label small fw-bold"
                  htmlFor="en-guardian"
                >
                  Adulto responsable (si es menor)
                </label>
                <input
                  id="en-guardian"
                  className="form-control"
                  value={form.guardianName}
                  onChange={set("guardianName")}
                />
              </div>
              <div className="col-5">
                <label
                  className="form-label small fw-bold"
                  htmlFor="en-guardian-dni"
                >
                  DNI del adulto
                </label>
                <input
                  id="en-guardian-dni"
                  inputMode="numeric"
                  className="form-control"
                  value={form.guardianDni}
                  onChange={set("guardianDni")}
                />
              </div>
              <div className="col-6">
                <label className="form-label small fw-bold" htmlFor="en-phone">
                  Teléfono *
                </label>
                <input
                  id="en-phone"
                  type="tel"
                  required
                  className="form-control"
                  value={form.phone}
                  onChange={set("phone")}
                />
              </div>
              <div className="col-6">
                <label className="form-label small fw-bold" htmlFor="en-email">
                  Email
                </label>
                <input
                  id="en-email"
                  type="email"
                  className="form-control"
                  value={form.email}
                  onChange={set("email")}
                />
              </div>
              <div className="col-12">
                <label
                  className="form-label small fw-bold"
                  htmlFor="en-medical"
                >
                  Información médica a tener en cuenta
                </label>
                <input
                  id="en-medical"
                  maxLength={255}
                  className="form-control"
                  value={form.medicalNotes}
                  onChange={set("medicalNotes")}
                />
              </div>
            </div>
            <p className="small text-muted mt-3 mb-0">
              Cuota mensual: {money(course.monthly_fee)} · socios al día{" "}
              {money(course.member_monthly_fee)}. El precio de socio se aplica
              solo si el DNI de quien cursa o del adulto figura como socio con
              la cuota al día.
            </p>
            {error && (
              <div className="alert alert-danger small mt-3 mb-0">{error}</div>
            )}
          </div>
          <div className="modal-footer">
            <button
              type="submit"
              className="btn btn-dark fw-bold w-100"
              disabled={busy}
            >
              {busy
                ? "Enviando..."
                : course.available > 0
                  ? "Inscribirme"
                  : "Anotarme en lista de espera"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function PayFees() {
  const [dni, setDni] = useState("");
  const [fees, setFees] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const search = async (e) => {
    e.preventDefault();
    setError(null);
    try {
      setFees(await getPendingFees(dni));
    } catch (err) {
      setError(errorText(err, "No se pudo consultar."));
    }
  };

  const pay = async (fee) => {
    setBusy(true);
    try {
      const { checkoutUrl } = await payFeeOnline(fee.id, dni);
      window.location.assign(checkoutUrl);
    } catch (err) {
      setError(errorText(err, "No se pudo iniciar el pago."));
      setBusy(false);
    }
  };

  return (
    <div className="card border-0 shadow-sm p-4 mt-4">
      <h2 className="h5 fw-bold">Pagar la cuota de un curso</h2>
      <form className="d-flex gap-2 mb-3" onSubmit={search}>
        <input
          className="form-control"
          inputMode="numeric"
          required
          placeholder="DNI de quien cursa"
          aria-label="DNI de quien cursa"
          value={dni}
          onChange={(e) => setDni(e.target.value)}
        />
        <button className="btn btn-dark fw-bold" type="submit">
          Consultar
        </button>
      </form>
      {error && <div className="alert alert-danger small">{error}</div>}
      {fees && fees.length === 0 && (
        <p className="small text-success mb-0">
          No hay cuotas pendientes. ¡Está todo al día!
        </p>
      )}
      {fees?.map((f) => (
        <div
          key={f.id}
          className="d-flex justify-content-between align-items-center border-top py-2 small"
        >
          <span>
            {f.course} · {periodLabel(f.period)} ({f.student})
          </span>
          <button
            type="button"
            className="btn btn-outline-dark btn-sm fw-bold"
            disabled={busy}
            onClick={() => pay(f)}
          >
            Pagar {money(f.amount)}
          </button>
        </div>
      ))}
    </div>
  );
}

export default function Cursos() {
  const [courses, setCourses] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [enrolling, setEnrolling] = useState(null);
  const [done, setDone] = useState(null);
  const [mpReturn] = useMercadoPagoReturn();
  const [onlinePayments, setOnlinePayments] = useState(false);

  useEffect(() => {
    getPublicSettings()
      .then((s) => setOnlinePayments(Boolean(s.pagos_online)))
      .catch(() => setOnlinePayments(false));
  }, []);

  useEffect(() => {
    getPublicCourses()
      .then(setCourses)
      .catch(() => setLoadError(true));
  }, []);

  return (
    <div className="py-5 bg-light min-vh-100">
      <div className="container text-center mb-4">
        <h1 className="section-title mb-2">Cursos y escuelitas</h1>
        <p className="lead text-muted mx-auto" style={{ maxWidth: 650 }}>
          Actividades para chicos y grandes. Inscribite online y elegí tu
          horario.
        </p>
      </div>

      <div className="container" style={{ maxWidth: 1000 }}>
        {mpReturn?.phase === "approved" && (
          <div className="alert alert-success">¡Pago acreditado! Gracias.</div>
        )}
        {mpReturn?.phase === "confirming" && (
          <div className="alert alert-info">Confirmando el pago...</div>
        )}
        {["failed", "pending", "unconfirmed"].includes(mpReturn?.phase) && (
          <div className="alert alert-warning">
            {mpReturn.phase === "failed"
              ? "El pago no se completó. Podés intentarlo de nuevo."
              : "El pago todavía no se acreditó. Se acredita solo cuando Mercado Pago lo apruebe."}
          </div>
        )}
        {done && (
          <div className="alert alert-success">
            {done.status === "lista_espera"
              ? `El curso ${done.course} está completo: quedaste en lista de espera. Te avisamos si se libera un lugar.`
              : `¡Listo! Inscripción a ${done.course} registrada${done.firstFee ? `. La cuota de este mes (${money(done.firstFee)}) se paga en el club o desde esta página` : ""}.`}
          </div>
        )}

        {loadError && (
          <div className="alert alert-light border text-center">
            No pudimos cargar los cursos. Probá más tarde.
          </div>
        )}
        {courses && courses.length === 0 && (
          <div className="alert alert-light border text-center">
            Todavía no hay cursos publicados. Consultá en el club.
          </div>
        )}

        <div className="row g-3">
          {courses?.map((c) => (
            <div className="col-12 col-md-6 col-lg-4" key={c.id}>
              <div className="card h-100 border-0 shadow-sm p-3">
                <span className="small text-uppercase text-muted fw-bold">
                  {c.discipline}
                </span>
                <h2 className="h5 fw-bold mb-1">{c.name}</h2>
                {c.description && <p className="small mb-2">{c.description}</p>}
                <ul className="list-unstyled small mb-3">
                  {c.schedule && <li>🕒 {c.schedule}</li>}
                  {c.age_range && <li>👥 {c.age_range}</li>}
                  {c.coach_name && <li>Profe: {c.coach_name}</li>}
                </ul>
                <div className="d-flex justify-content-between small">
                  <span>Socios</span>
                  <strong className="text-success">
                    {money(c.member_monthly_fee)}/mes
                  </strong>
                </div>
                <div className="d-flex justify-content-between small mb-3">
                  <span>No socios</span>
                  <strong>{money(c.monthly_fee)}/mes</strong>
                </div>
                <div className="mt-auto">
                  <p
                    className={`small mb-2 ${c.available > 0 ? "text-success" : "text-warning"}`}
                  >
                    {c.available > 0
                      ? `${c.available} lugares disponibles`
                      : "Completo: lista de espera"}
                  </p>
                  <button
                    type="button"
                    className="btn btn-dark btn-sm fw-bold w-100"
                    onClick={() => setEnrolling(c)}
                  >
                    {c.available > 0
                      ? "Inscribirme"
                      : "Anotarme en lista de espera"}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>

        {onlinePayments ? (
          <PayFees />
        ) : (
          <p className="small text-muted text-center mt-4">
            Las cuotas de los cursos se pagan en el club.
          </p>
        )}
      </div>

      {enrolling && (
        <EnrollModal
          course={enrolling}
          onClose={() => setEnrolling(null)}
          onDone={(result) => {
            setEnrolling(null);
            setDone(result);
            getPublicCourses()
              .then(setCourses)
              .catch(() => {});
          }}
        />
      )}
    </div>
  );
}
