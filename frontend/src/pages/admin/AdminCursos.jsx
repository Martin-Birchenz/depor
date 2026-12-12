import { useCallback, useEffect, useState } from "react";
import { useToast } from "../../hooks/useToast";
import {
  getCourses,
  createCourse,
  updateCourse,
  getEnrollments,
  enrollFromPanel,
  setEnrollmentStatus,
  payFeeAtClub,
  generateFees,
  getCourseSummary,
  getAttendance,
  saveAttendance,
} from "../../service/course.service";
import { todayAR, money } from "../../utils/dates";

const errorText = (err, fallback) =>
  err.response?.data?.errors
    ?.map((e) => `${e.field}: ${e.message}`)
    .join(" · ") ||
  err.response?.data?.message ||
  fallback;

const EMPTY_COURSE = {
  name: "",
  discipline: "Natación",
  coach_name: "",
  description: "",
  schedule: "",
  age_range: "",
  capacity: 20,
  monthly_fee: 0,
  member_monthly_fee: 0,
  is_public: true,
  is_active: true,
};

function ModalShell({
  title,
  onClose,
  onSubmit,
  busy,
  submitLabel,
  children,
  size = "",
}) {
  return (
    <div
      className="modal fade show d-block"
      tabIndex="-1"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cursos-modal-title"
      style={{ backgroundColor: "rgba(0,0,0,0.6)" }}
    >
      <div
        className={`modal-dialog modal-dialog-centered modal-dialog-scrollable ${size}`}
      >
        <form
          className="modal-content border-0 shadow"
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit();
          }}
        >
          <div className="modal-header bg-black text-white">
            <h2 className="modal-title h5 fw-bold" id="cursos-modal-title">
              {title}
            </h2>
            <button
              type="button"
              className="btn-close btn-close-white"
              aria-label="Cerrar"
              onClick={onClose}
            />
          </div>
          <div className="modal-body p-4">{children}</div>
          <div className="modal-footer">
            <button
              type="submit"
              className="btn btn-dark fw-bold"
              disabled={busy}
            >
              {busy ? "Guardando..." : submitLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function CourseModal({ course, onClose, onSaved }) {
  const { addToast } = useToast();
  const [form, setForm] = useState(
    course
      ? {
          ...EMPTY_COURSE,
          ...course,
          is_public: Boolean(course.is_public),
          is_active: Boolean(course.is_active),
        }
      : EMPTY_COURSE,
  );
  const [busy, setBusy] = useState(false);
  const set =
    (k, numeric = false) =>
    (e) =>
      setForm({
        ...form,
        [k]: numeric ? Number(e.target.value) : e.target.value,
      });

  const submit = async () => {
    setBusy(true);
    const payload = Object.fromEntries(
      Object.keys(EMPTY_COURSE).map((k) => [k, form[k]]),
    );
    try {
      if (course) await updateCourse(course.id, payload);
      else await createCourse(payload);
      addToast("Curso guardado", "success");
      onSaved();
    } catch (err) {
      addToast(errorText(err, "No se pudo guardar"), "error");
      setBusy(false);
    }
  };

  return (
    <ModalShell
      title={course ? `Editar ${course.name}` : "Nuevo curso"}
      onClose={onClose}
      onSubmit={submit}
      busy={busy}
      submitLabel="Guardar"
      size="modal-lg"
    >
      <div className="row g-3">
        <div className="col-md-6">
          <label className="form-label small fw-bold" htmlFor="co-name">
            Nombre
          </label>
          <input
            id="co-name"
            required
            className="form-control"
            placeholder="Ej: Natación infantil inicial"
            value={form.name}
            onChange={set("name")}
          />
        </div>
        <div className="col-md-6">
          <label className="form-label small fw-bold" htmlFor="co-disc">
            Tipo de curso
          </label>
          <input
            id="co-disc"
            required
            className="form-control"
            placeholder="Ej: Natación, Aquagym"
            value={form.discipline}
            onChange={set("discipline")}
          />
        </div>
        <div className="col-md-6">
          <label className="form-label small fw-bold" htmlFor="co-coach">
            Profesor/a
          </label>
          <input
            id="co-coach"
            className="form-control"
            value={form.coach_name || ""}
            onChange={set("coach_name")}
          />
        </div>
        <div className="col-md-6">
          <label className="form-label small fw-bold" htmlFor="co-sched">
            Días y horario
          </label>
          <input
            id="co-sched"
            className="form-control"
            placeholder="Ej: Lunes y miércoles 18 hs"
            value={form.schedule || ""}
            onChange={set("schedule")}
          />
        </div>
        <div className="col-md-4">
          <label className="form-label small fw-bold" htmlFor="co-age">
            Edades
          </label>
          <input
            id="co-age"
            className="form-control"
            placeholder="Ej: 6 a 10 años"
            value={form.age_range || ""}
            onChange={set("age_range")}
          />
        </div>
        <div className="col-4 col-md-2">
          <label className="form-label small fw-bold" htmlFor="co-cap">
            Cupo
          </label>
          <input
            id="co-cap"
            type="number"
            min="1"
            required
            className="form-control"
            value={form.capacity}
            onChange={set("capacity", true)}
          />
        </div>
        <div className="col-4 col-md-3">
          <label className="form-label small fw-bold" htmlFor="co-fee">
            Cuota no socio ($)
          </label>
          <input
            id="co-fee"
            type="number"
            min="0"
            required
            className="form-control"
            value={form.monthly_fee}
            onChange={set("monthly_fee", true)}
          />
        </div>
        <div className="col-4 col-md-3">
          <label className="form-label small fw-bold" htmlFor="co-mfee">
            Cuota socio ($)
          </label>
          <input
            id="co-mfee"
            type="number"
            min="0"
            required
            className="form-control"
            value={form.member_monthly_fee}
            onChange={set("member_monthly_fee", true)}
          />
        </div>
        <div className="col-12">
          <label className="form-label small fw-bold" htmlFor="co-desc">
            Descripción (se ve en la web)
          </label>
          <textarea
            id="co-desc"
            rows="2"
            maxLength={500}
            className="form-control"
            value={form.description || ""}
            onChange={set("description")}
          />
        </div>
        <div className="col-12 d-flex gap-4">
          <div className="form-check form-switch">
            <input
              id="co-public"
              className="form-check-input"
              type="checkbox"
              role="switch"
              checked={form.is_public}
              onChange={(e) =>
                setForm({ ...form, is_public: e.target.checked })
              }
            />
            <label className="form-check-label small" htmlFor="co-public">
              Publicado en la web
            </label>
          </div>
          <div className="form-check form-switch">
            <input
              id="co-active"
              className="form-check-input"
              type="checkbox"
              role="switch"
              checked={form.is_active}
              onChange={(e) =>
                setForm({ ...form, is_active: e.target.checked })
              }
            />
            <label className="form-check-label small" htmlFor="co-active">
              Activo
            </label>
          </div>
        </div>
      </div>
    </ModalShell>
  );
}

function EnrollModal({ course, onClose, onSaved }) {
  const { addToast } = useToast();
  const [form, setForm] = useState({
    studentName: "",
    dni: "",
    birthDate: "",
    guardianName: "",
    guardianDni: "",
    phone: "",
    email: "",
    medicalNotes: "",
  });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async () => {
    setBusy(true);
    try {
      const res = await enrollFromPanel(course.id, form);
      addToast(
        res.status === "lista_espera"
          ? "Curso completo: quedó en lista de espera"
          : `Inscripto${res.isMember ? " (socio)" : ""}. Cuota del mes: ${money(res.firstFee)}`,
        "success",
      );
      onSaved();
    } catch (err) {
      addToast(errorText(err, "No se pudo inscribir"), "error");
      setBusy(false);
    }
  };

  return (
    <ModalShell
      title={`Inscribir en ${course.name}`}
      onClose={onClose}
      onSubmit={submit}
      busy={busy}
      submitLabel="Inscribir"
    >
      <div className="row g-3">
        <div className="col-12">
          <label className="form-label small fw-bold" htmlFor="ae-name">
            Nombre y apellido
          </label>
          <input
            id="ae-name"
            required
            className="form-control"
            value={form.studentName}
            onChange={set("studentName")}
          />
        </div>
        <div className="col-6">
          <label className="form-label small fw-bold" htmlFor="ae-dni">
            DNI
          </label>
          <input
            id="ae-dni"
            required
            inputMode="numeric"
            className="form-control"
            value={form.dni}
            onChange={set("dni")}
          />
        </div>
        <div className="col-6">
          <label className="form-label small fw-bold" htmlFor="ae-phone">
            Teléfono
          </label>
          <input
            id="ae-phone"
            required
            className="form-control"
            value={form.phone}
            onChange={set("phone")}
          />
        </div>
        <div className="col-7">
          <label className="form-label small fw-bold" htmlFor="ae-guardian">
            Adulto responsable
          </label>
          <input
            id="ae-guardian"
            className="form-control"
            value={form.guardianName}
            onChange={set("guardianName")}
          />
        </div>
        <div className="col-5">
          <label className="form-label small fw-bold" htmlFor="ae-gdni">
            DNI adulto
          </label>
          <input
            id="ae-gdni"
            inputMode="numeric"
            className="form-control"
            value={form.guardianDni}
            onChange={set("guardianDni")}
          />
        </div>
      </div>
    </ModalShell>
  );
}

function AttendanceTab({ course }) {
  const { addToast } = useToast();
  const [date, setDate] = useState(todayAR());
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getAttendance(course.id, date)
      .then((data) =>
        setRows(data.map((r) => ({ ...r, present: r.present ?? false }))),
      )
      .catch(() => addToast("No se pudo cargar la asistencia", "error"));
  }, [course.id, date, addToast]);

  const save = async () => {
    setBusy(true);
    try {
      await saveAttendance(
        course.id,
        date,
        rows.map((r) => ({
          enrollmentId: r.enrollment_id,
          present: r.present,
        })),
      );
      addToast("Asistencia guardada", "success");
    } catch (err) {
      addToast(errorText(err, "No se pudo guardar"), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="d-flex gap-2 align-items-center mb-3">
        <label className="small fw-bold" htmlFor="att-date">
          Clase del
        </label>
        <input
          id="att-date"
          type="date"
          className="form-control form-control-sm w-auto"
          value={date}
          onChange={(e) => e.target.value && setDate(e.target.value)}
        />
        <span className="small text-muted ms-auto">
          {rows.filter((r) => r.present).length} de {rows.length} presentes
        </span>
      </div>
      {rows.length === 0 ? (
        <p className="small text-muted">No hay alumnos activos.</p>
      ) : (
        <ul className="list-group mb-3">
          {rows.map((r, i) => (
            <li key={r.enrollment_id} className="list-group-item">
              <div className="form-check">
                <input
                  id={`att-${r.enrollment_id}`}
                  className="form-check-input"
                  type="checkbox"
                  checked={r.present}
                  onChange={(e) =>
                    setRows(
                      rows.map((x, j) =>
                        j === i ? { ...x, present: e.target.checked } : x,
                      ),
                    )
                  }
                />
                <label
                  className="form-check-label"
                  htmlFor={`att-${r.enrollment_id}`}
                >
                  {r.student_name}
                </label>
              </div>
            </li>
          ))}
        </ul>
      )}
      <button
        type="button"
        className="btn btn-dark fw-bold"
        disabled={busy || rows.length === 0}
        onClick={save}
      >
        {busy ? "Guardando..." : "Guardar asistencia"}
      </button>
    </div>
  );
}

function EnrollmentsTab({ course, onChanged }) {
  const { addToast } = useToast();
  const [rows, setRows] = useState([]);
  const [paying, setPaying] = useState(null);
  const [method, setMethod] = useState("efectivo");
  const [enrolling, setEnrolling] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    getEnrollments(course.id)
      .then(setRows)
      .catch(() => addToast("No se pudieron cargar los inscriptos", "error"));
  }, [course.id, reload, addToast]);

  const refresh = () => {
    setReload((r) => r + 1);
    onChanged();
  };

  const changeStatus = async (row, status) => {
    try {
      await setEnrollmentStatus(row.id, status);
      addToast("Inscripción actualizada", "success");
      refresh();
    } catch (err) {
      addToast(errorText(err, "No se pudo actualizar"), "error");
    }
  };

  const pay = async () => {
    try {
      await payFeeAtClub(paying.fee_id, method);
      addToast("Cuota cobrada", "success");
      setPaying(null);
      refresh();
    } catch (err) {
      addToast(errorText(err, "No se pudo cobrar"), "error");
    }
  };

  return (
    <div>
      <div className="d-flex justify-content-between mb-3">
        <span className="small text-muted">Cuota del mes en curso</span>
        <button
          type="button"
          className="btn btn-dark btn-sm fw-bold"
          onClick={() => setEnrolling(true)}
        >
          + Inscribir
        </button>
      </div>
      {rows.length === 0 ? (
        <p className="small text-muted">Todavía no hay inscriptos.</p>
      ) : (
        <div className="table-responsive">
          <table className="table table-sm align-middle small">
            <thead className="table-light">
              <tr>
                <th>Alumno/a</th>
                <th>Contacto</th>
                <th>Estado</th>
                <th>Cuota del mes</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr
                  key={r.id}
                  className={r.status === "baja" ? "text-muted" : ""}
                >
                  <td>
                    {r.student_name}
                    <div className="text-muted">
                      DNI {r.student_dni}
                      {r.member_id ? " · socio" : ""}
                      {r.source === "online" ? " · online" : ""}
                    </div>
                    {r.medical_notes && (
                      <div className="text-danger">⚕ {r.medical_notes}</div>
                    )}
                  </td>
                  <td>
                    <a href={`tel:${r.phone}`}>{r.phone}</a>
                    {r.guardian_name && (
                      <div className="text-muted">{r.guardian_name}</div>
                    )}
                  </td>
                  <td>
                    <span
                      className={`badge ${r.status === "activo" ? "bg-success" : r.status === "lista_espera" ? "bg-info text-dark" : "bg-secondary"}`}
                    >
                      {r.status.replace("_", " ")}
                    </span>
                    {r.overdue_fees > 0 && (
                      <div className="text-danger">
                        {r.overdue_fees} cuota(s) atrasada(s)
                      </div>
                    )}
                  </td>
                  <td>
                    {!r.fee_id ? (
                      <span className="text-muted">—</span>
                    ) : r.fee_status === "pagado" ? (
                      <span className="text-success">
                        Pagada {money(r.fee_amount)}
                        {r.fee_source === "mercadopago" ? " (online)" : ""}
                      </span>
                    ) : r.fee_status === "anulado" ? (
                      <span className="text-muted">Anulada</span>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-link btn-sm p-0"
                        onClick={() => setPaying(r)}
                      >
                        Cobrar {money(r.fee_amount)}
                      </button>
                    )}
                  </td>
                  <td className="text-end">
                    <select
                      className="form-select form-select-sm w-auto d-inline-block"
                      aria-label={`Estado de ${r.student_name}`}
                      value={r.status}
                      onChange={(e) => changeStatus(r, e.target.value)}
                    >
                      <option value="activo">Activo</option>
                      <option value="lista_espera">Lista de espera</option>
                      <option value="baja">Baja</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {paying && (
        <ModalShell
          title={`Cobrar cuota · ${paying.student_name}`}
          onClose={() => setPaying(null)}
          onSubmit={pay}
          submitLabel={`Cobrar ${money(paying.fee_amount)}`}
        >
          <label className="form-label small fw-bold" htmlFor="fee-method">
            Medio de pago
          </label>
          <select
            id="fee-method"
            className="form-select"
            value={method}
            onChange={(e) => setMethod(e.target.value)}
          >
            <option value="efectivo">Efectivo</option>
            <option value="transferencia">Transferencia</option>
            <option value="debito">Débito</option>
            <option value="credito">Crédito</option>
            <option value="mercadopago_qr">Mercado Pago (QR)</option>
          </select>
        </ModalShell>
      )}
      {enrolling && (
        <EnrollModal
          course={course}
          onClose={() => setEnrolling(false)}
          onSaved={() => {
            setEnrolling(false);
            refresh();
          }}
        />
      )}
    </div>
  );
}

export default function AdminCursos() {
  const { addToast } = useToast();
  const [courses, setCourses] = useState([]);
  const [summary, setSummary] = useState([]);
  const [selected, setSelected] = useState(null);
  const [tab, setTab] = useState("inscriptos");
  const [editing, setEditing] = useState(null);

  const load = useCallback(() => {
    Promise.all([getCourses(true), getCourseSummary()])
      .then(([c, s]) => {
        setCourses(c);
        setSummary(s);
      })
      .catch(() => addToast("No se pudieron cargar los cursos", "error"));
  }, [addToast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleGenerate = async () => {
    try {
      const res = await generateFees();
      addToast(res.message, "success");
      load();
    } catch (err) {
      addToast(errorText(err, "No se pudieron generar las cuotas"), "error");
    }
  };

  const totals = summary.reduce(
    (acc, s) => ({
      collected: acc.collected + s.collected,
      pending: acc.pending + s.pending,
    }),
    { collected: 0, pending: 0 },
  );
  const current = selected ? courses.find((c) => c.id === selected) : null;

  return (
    <div>
      <div className="d-flex flex-column flex-md-row justify-content-between align-items-md-center gap-3 mb-4">
        <div>
          <h2 className="h4 fw-bold mb-1">Cursos de natación</h2>
          <span className="text-muted small">
            Cobrado este mes: <strong>{money(totals.collected)}</strong> ·
            pendiente: <strong>{money(totals.pending)}</strong>
          </span>
        </div>
        <div className="d-flex gap-2">
          <button
            type="button"
            className="btn btn-outline-dark btn-sm fw-bold"
            onClick={handleGenerate}
            title="Se hace sola el día 1 de cada mes"
          >
            Generar cuotas del mes
          </button>
          <button
            type="button"
            className="btn btn-dark btn-sm fw-bold"
            onClick={() => setEditing("new")}
          >
            + Nuevo curso
          </button>
        </div>
      </div>

      {courses.length === 0 ? (
        <div className="card border-0 shadow-sm p-4 text-center text-muted">
          Todavía no hay cursos. Creá el primero (por ejemplo, natación
          infantil, perfeccionamiento o aquagym).
        </div>
      ) : (
        <div className="row g-3 mb-4">
          {courses.map((c) => {
            const s = summary.find((x) => x.id === c.id);
            return (
              <div className="col-12 col-md-6 col-xl-4" key={c.id}>
                <button
                  type="button"
                  className={`card border-0 shadow-sm p-3 w-100 text-start ${selected === c.id ? "border border-2 border-dark" : ""} ${c.is_active ? "" : "opacity-50"}`}
                  onClick={() => setSelected(c.id)}
                  aria-pressed={selected === c.id}
                >
                  <div className="d-flex justify-content-between">
                    <span className="small text-uppercase text-muted fw-bold">
                      {c.discipline}
                    </span>
                    {!c.is_public && (
                      <span className="badge bg-light text-dark border">
                        No publicado
                      </span>
                    )}
                  </div>
                  <div className="fw-bold">{c.name}</div>
                  <div className="small text-muted">
                    {c.schedule}
                    {c.coach_name ? ` · ${c.coach_name}` : ""}
                  </div>
                  <div className="small mt-2">
                    {c.enrolled}/{c.capacity} inscriptos
                    {c.waitlist ? ` · ${c.waitlist} en espera` : ""}
                  </div>
                  {s && s.fees > 0 && (
                    <div className="small">
                      Cuotas del mes: {s.paid}/{s.fees} pagas ·{" "}
                      {money(s.collected)}
                    </div>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {current && (
        <div className="card border-0 shadow-sm p-3 p-md-4">
          <div className="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
            <h3 className="h5 fw-bold mb-0">{current.name}</h3>
            <div className="d-flex gap-2">
              <button
                type="button"
                className="btn btn-outline-dark btn-sm"
                onClick={() => setEditing(current)}
              >
                Editar curso
              </button>
            </div>
          </div>
          <ul className="nav nav-pills mb-3 gap-2" role="tablist">
            {[
              ["inscriptos", "Inscriptos y cuotas"],
              ["asistencia", "Asistencia"],
            ].map(([k, l]) => (
              <li className="nav-item" key={k}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === k}
                  className={`nav-link fw-bold ${tab === k ? "active bg-dark" : "text-dark"}`}
                  onClick={() => setTab(k)}
                >
                  {l}
                </button>
              </li>
            ))}
          </ul>
          {tab === "inscriptos" ? (
            <EnrollmentsTab course={current} onChanged={load} />
          ) : (
            <AttendanceTab course={current} />
          )}
        </div>
      )}

      {editing && (
        <CourseModal
          course={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            load();
          }}
        />
      )}
    </div>
  );
}
