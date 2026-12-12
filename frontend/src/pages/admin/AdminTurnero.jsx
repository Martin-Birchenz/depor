import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../hooks/useToast";
import {
  getAdminDay,
  createAdminBooking,
  updateAdminBookingStatus,
  updateAdminBookingPayment,
  quoteBooking,
} from "../../service/booking.service";
import {
  todayAR,
  addDays,
  weekdayShort,
  formatDateAR,
  money,
} from "../../utils/dates";

const SPORTS = [
  { key: "futbol_5", label: "Fútbol 5", role: "futbol" },
  { key: "tenis", label: "Tenis", role: "tenis" },
  { key: "padel", label: "Pádel", role: "padel" },
  { key: "pelota_paleta", label: "Pelota Paleta", role: "pelota_paleta" },
];
const SUPER = ["admin", "adminBirchenz", "secretaria"];

const STATUS_STYLE = {
  confirmada: { bg: "#e8f5e9", border: "#2e7d32", label: "Confirmada" },
  pendiente_pago: { bg: "#fff8e1", border: "#f9a825", label: "Esperando seña" },
  completada: { bg: "#eceff1", border: "#607d8b", label: "Jugada" },
};

const PAYMENT_LABELS = {
  pendiente: "Sin cobrar",
  efectivo: "Cobrado (efectivo)",
  mercadopago: "Cobrado / seña MP",
};

const errorText = (err, fallback) =>
  err.response?.data?.errors?.map((e) => e.message).join(", ") ||
  err.response?.data?.message ||
  fallback;

function Modal({ title, onClose, children, footer, onSubmit }) {
  const Wrapper = onSubmit ? "form" : "div";
  return (
    <div
      className="modal fade show d-block"
      tabIndex="-1"
      role="dialog"
      aria-modal="true"
      aria-labelledby="turnero-modal-title"
      style={{ backgroundColor: "rgba(0,0,0,0.6)" }}
    >
      <div className="modal-dialog modal-dialog-centered">
        <Wrapper
          className="modal-content border-0 shadow"
          onSubmit={
            onSubmit
              ? (e) => {
                  e.preventDefault();
                  onSubmit();
                }
              : undefined
          }
        >
          <div className="modal-header bg-black text-white">
            <h2 className="modal-title h5 fw-bold" id="turnero-modal-title">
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
          {footer && <div className="modal-footer">{footer}</div>}
        </Wrapper>
      </div>
    </div>
  );
}

function NewBookingModal({ facility, slot, date, onClose, onSaved }) {
  const { addToast } = useToast();
  const [form, setForm] = useState({
    clientName: "",
    clientPhone: "",
    dni: "",
    price: facility.price,
    paymentMethod: "pendiente",
    weeks: 1,
    notes: "",
  });
  const [memberInfo, setMemberInfo] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const dni = form.dni.replace(/\D/g, "");
    if (dni.length < 7) return undefined;
    const t = setTimeout(() => {
      quoteBooking(facility.id, dni)
        .then((q) => {
          setMemberInfo(q);
          setForm((f) => ({ ...f, price: q.price }));
        })
        .catch(() => setMemberInfo(null));
    }, 400);
    return () => clearTimeout(t);
  }, [form.dni, facility.id]);

  const submit = async () => {
    setBusy(true);
    try {
      const res = await createAdminBooking({
        facilityId: facility.id,
        date,
        start: slot.start,
        end: slot.end,
        ...form,
        price: Number(form.price),
        weeks: Number(form.weeks),
      });
      addToast(res.message, res.data.skipped.length ? "error" : "success");
      onSaved();
    } catch (err) {
      addToast(errorText(err, "No se pudo reservar"), "error");
      setBusy(false);
    }
  };

  return (
    <Modal
      title={`${facility.name} · ${slot.start} a ${slot.end}`}
      onClose={onClose}
      onSubmit={submit}
      footer={
        <button type="submit" className="btn btn-dark fw-bold" disabled={busy}>
          {busy ? "Reservando..." : "Reservar"}
        </button>
      }
    >
      <p className="small text-muted">
        {weekdayShort(date)} {formatDateAR(date)}
      </p>
      <div className="row g-3">
        <div className="col-12">
          <label className="form-label small fw-bold" htmlFor="nb-name">
            Nombre
          </label>
          <input
            id="nb-name"
            required
            className="form-control"
            value={form.clientName}
            onChange={(e) => setForm({ ...form, clientName: e.target.value })}
          />
        </div>
        <div className="col-6">
          <label className="form-label small fw-bold" htmlFor="nb-phone">
            Teléfono
          </label>
          <input
            id="nb-phone"
            required
            className="form-control"
            value={form.clientPhone}
            onChange={(e) => setForm({ ...form, clientPhone: e.target.value })}
          />
        </div>
        <div className="col-6">
          <label className="form-label small fw-bold" htmlFor="nb-dni">
            DNI (para precio de socio)
          </label>
          <input
            id="nb-dni"
            inputMode="numeric"
            className="form-control"
            value={form.dni}
            onChange={(e) => setForm({ ...form, dni: e.target.value })}
          />
          {memberInfo && form.dni.replace(/\D/g, "").length >= 7 && (
            <div
              className={`small ${memberInfo.isMember ? "text-success" : "text-muted"}`}
            >
              {memberInfo.isMember
                ? "Socio/a al día"
                : memberInfo.memberWithDebt
                  ? "Socio/a con cuota vencida"
                  : "No socio"}
            </div>
          )}
        </div>
        <div className="col-4">
          <label className="form-label small fw-bold" htmlFor="nb-price">
            Precio ($)
          </label>
          <input
            id="nb-price"
            type="number"
            min="0"
            required
            className="form-control"
            value={form.price}
            onChange={(e) => setForm({ ...form, price: e.target.value })}
          />
        </div>
        <div className="col-4">
          <label className="form-label small fw-bold" htmlFor="nb-pay">
            Cobro
          </label>
          <select
            id="nb-pay"
            className="form-select"
            value={form.paymentMethod}
            onChange={(e) =>
              setForm({ ...form, paymentMethod: e.target.value })
            }
          >
            <option value="pendiente">Sin cobrar</option>
            <option value="efectivo">Cobrado</option>
          </select>
        </div>
        <div className="col-4">
          <label className="form-label small fw-bold" htmlFor="nb-weeks">
            Repetir
          </label>
          <select
            id="nb-weeks"
            className="form-select"
            value={form.weeks}
            onChange={(e) => setForm({ ...form, weeks: e.target.value })}
          >
            <option value={1}>Solo este día</option>
            <option value={4}>4 semanas</option>
            <option value={8}>8 semanas</option>
            <option value={12}>12 semanas</option>
            <option value={26}>26 semanas</option>
          </select>
        </div>
        <div className="col-12">
          <label className="form-label small fw-bold" htmlFor="nb-notes">
            Nota
          </label>
          <input
            id="nb-notes"
            maxLength={200}
            className="form-control"
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
          />
        </div>
      </div>
      {Number(form.weeks) > 1 && (
        <p className="small text-muted mt-3 mb-0">
          Turno fijo: se reserva el mismo horario cada semana. Las fechas
          ocupadas se saltean y se informan.
        </p>
      )}
    </Modal>
  );
}

function BookingDetailModal({ reservation, facilityName, onClose, onChanged }) {
  const { addToast } = useToast();
  const [busy, setBusy] = useState(false);

  const run = async (fn, okMessage) => {
    setBusy(true);
    try {
      await fn();
      addToast(okMessage, "success");
      onChanged();
    } catch (err) {
      addToast(errorText(err, "No se pudo actualizar"), "error");
      setBusy(false);
    }
  };

  const r = reservation;
  return (
    <Modal title={`${facilityName} · ${r.start} a ${r.end}`} onClose={onClose}>
      <dl className="row small mb-3">
        <dt className="col-4">Cliente</dt>
        <dd className="col-8">
          {r.clientName}
          {r.isMember ? " (socio)" : ""}
        </dd>
        <dt className="col-4">Teléfono</dt>
        <dd className="col-8">
          <a href={`tel:${r.clientPhone}`}>{r.clientPhone}</a>
        </dd>
        {r.clientDni && (
          <>
            <dt className="col-4">DNI</dt>
            <dd className="col-8">{r.clientDni}</dd>
          </>
        )}
        <dt className="col-4">Precio</dt>
        <dd className="col-8">
          {money(r.price)}
          {r.deposit ? ` · seña ${money(r.deposit)}` : ""}
        </dd>
        <dt className="col-4">Cobro</dt>
        <dd className="col-8">
          {PAYMENT_LABELS[r.paymentMethod] || r.paymentMethod}
        </dd>
        <dt className="col-4">Estado</dt>
        <dd className="col-8">{STATUS_STYLE[r.status]?.label || r.status}</dd>
        <dt className="col-4">Origen</dt>
        <dd className="col-8">
          {r.source === "online" ? "Reserva online" : "Panel"}
          {r.seriesId ? " · turno fijo semanal" : ""}
        </dd>
        {r.notes && (
          <>
            <dt className="col-4">Notas</dt>
            <dd className="col-8">{r.notes}</dd>
          </>
        )}
      </dl>
      <div className="d-flex flex-wrap gap-2">
        {r.paymentMethod === "pendiente" && (
          <button
            type="button"
            className="btn btn-success btn-sm fw-bold"
            disabled={busy}
            onClick={() =>
              run(
                () => updateAdminBookingPayment(r.id, "efectivo"),
                "Marcado como cobrado",
              )
            }
          >
            Marcar cobrado
          </button>
        )}
        {r.status === "confirmada" && (
          <button
            type="button"
            className="btn btn-outline-dark btn-sm"
            disabled={busy}
            onClick={() =>
              run(
                () => updateAdminBookingStatus(r.id, "completada"),
                "Turno marcado como jugado",
              )
            }
          >
            Marcar jugado
          </button>
        )}
        <button
          type="button"
          className="btn btn-outline-danger btn-sm"
          disabled={busy}
          onClick={() =>
            run(
              () => updateAdminBookingStatus(r.id, "cancelada"),
              "Turno cancelado",
            )
          }
        >
          Cancelar este turno
        </button>
        {r.seriesId && (
          <button
            type="button"
            className="btn btn-danger btn-sm"
            disabled={busy}
            onClick={() =>
              run(
                () => updateAdminBookingStatus(r.id, "cancelada", true),
                "Turno fijo cancelado desde esta fecha",
              )
            }
          >
            Cancelar turno fijo (esta y siguientes)
          </button>
        )}
      </div>
    </Modal>
  );
}

export default function AdminTurnero() {
  const { user } = useAuth();
  const role = user?.role || user?.roleName || "";
  const allowed = SUPER.includes(role)
    ? SPORTS
    : SPORTS.filter((s) => s.role === role);
  const [sport, setSport] = useState(allowed[0]?.key || "tenis");
  const [date, setDate] = useState(todayAR());
  const [day, setDay] = useState(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(null);
  const [viewing, setViewing] = useState(null);
  const { addToast } = useToast();

  const load = useCallback(() => {
    getAdminDay(sport, date)
      .then(setDay)
      .catch((err) =>
        addToast(errorText(err, "No se pudo cargar la grilla"), "error"),
      )
      .finally(() => setLoading(false));
  }, [sport, date, addToast]);

  useEffect(() => {
    load();
  }, [load]);

  const findReservation = (facilityId, slot) =>
    day?.reservations.find(
      (r) =>
        r.facilityId === facilityId && r.start < slot.end && r.end > slot.start,
    );

  const occupied = day?.reservations.length || 0;
  const totalSlots = (day?.slots.length || 0) * (day?.facilities.length || 0);
  const toCollect =
    day?.reservations
      .filter(
        (r) => r.paymentMethod === "pendiente" && r.status !== "pendiente_pago",
      )
      .reduce((sum, r) => sum + r.price, 0) || 0;

  return (
    <div className="container-fluid py-4">
      <div className="d-flex flex-column flex-lg-row justify-content-between align-items-lg-center gap-3 mb-3">
        <div>
          <h2 className="fw-bold mb-1">Turnero</h2>
          <span className="text-muted small">
            Grilla del día por cancha. Tocá un horario libre para reservar.
          </span>
        </div>
        {day && (
          <div className="d-flex gap-4 small">
            <div>
              <span className="fs-5 fw-bold">{occupied}</span> / {totalSlots}{" "}
              turnos ocupados
            </div>
            <div>
              <span className="fs-5 fw-bold">{money(toCollect)}</span> a cobrar
            </div>
          </div>
        )}
      </div>

      <div className="d-flex flex-wrap gap-2 align-items-center mb-3">
        {allowed.length > 1 &&
          allowed.map((s) => (
            <button
              key={s.key}
              type="button"
              className={`btn btn-sm fw-bold ${sport === s.key ? "btn-dark" : "btn-outline-dark"}`}
              onClick={() => setSport(s.key)}
              aria-pressed={sport === s.key}
            >
              {s.label}
            </button>
          ))}
        <div className="ms-lg-auto d-flex gap-2 align-items-center">
          <button
            type="button"
            className="btn btn-outline-secondary btn-sm"
            aria-label="Día anterior"
            onClick={() => setDate(addDays(date, -1))}
          >
            ‹
          </button>
          <input
            type="date"
            className="form-control form-control-sm w-auto"
            aria-label="Fecha"
            value={date}
            onChange={(e) => e.target.value && setDate(e.target.value)}
          />
          <button
            type="button"
            className="btn btn-outline-secondary btn-sm"
            aria-label="Día siguiente"
            onClick={() => setDate(addDays(date, 1))}
          >
            ›
          </button>
          <button
            type="button"
            className="btn btn-outline-dark btn-sm"
            onClick={() => setDate(todayAR())}
          >
            Hoy
          </button>
          <span className="small fw-bold">
            {weekdayShort(date)} {formatDateAR(date)}
          </span>
        </div>
      </div>

      {loading ? (
        <p className="text-muted">Cargando grilla...</p>
      ) : !day || day.facilities.length === 0 ? (
        <p className="text-muted">
          No hay canchas activas para esta disciplina.
        </p>
      ) : (
        <div className="card border-0 shadow-sm">
          <div className="table-responsive">
            <table
              className="table table-bordered align-middle mb-0 small"
              style={{
                tableLayout: "fixed",
                minWidth: 160 + day.facilities.length * 170,
              }}
            >
              <thead className="table-light">
                <tr>
                  <th style={{ width: 110 }}>Horario</th>
                  {day.facilities.map((f) => (
                    <th key={f.id}>
                      {f.name}
                      <div className="fw-normal text-muted">
                        {f.price > 0
                          ? `${money(f.price)} · socio ${money(f.memberPrice)}`
                          : "Sin tarifa cargada"}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {day.slots.map((slot) => (
                  <tr key={slot.start}>
                    <th scope="row" className="text-nowrap">
                      {slot.start}–{slot.end}
                    </th>
                    {day.facilities.map((f) => {
                      const r = findReservation(f.id, slot);
                      if (r) {
                        const style =
                          STATUS_STYLE[r.status] || STATUS_STYLE.confirmada;
                        return (
                          <td key={f.id} className="p-1">
                            <button
                              type="button"
                              className="w-100 text-start border-0 rounded p-2"
                              style={{
                                background: style.bg,
                                borderLeft: `4px solid ${style.border}`,
                              }}
                              onClick={() =>
                                setViewing({
                                  reservation: r,
                                  facilityName: f.name,
                                })
                              }
                            >
                              <div className="fw-bold text-truncate">
                                {r.clientName}
                              </div>
                              <div className="text-muted text-truncate">
                                {style.label}
                                {r.source === "online" ? " · online" : ""}
                                {r.seriesId ? " · fijo" : ""}
                                {r.paymentMethod === "pendiente" &&
                                r.status !== "pendiente_pago"
                                  ? " · sin cobrar"
                                  : ""}
                              </div>
                            </button>
                          </td>
                        );
                      }
                      return (
                        <td key={f.id} className="p-1">
                          <button
                            type="button"
                            className="btn btn-light w-100 text-muted"
                            aria-label={`Reservar ${f.name} de ${slot.start} a ${slot.end}`}
                            onClick={() => setCreating({ facility: f, slot })}
                          >
                            Libre
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {creating && (
        <NewBookingModal
          facility={creating.facility}
          slot={creating.slot}
          date={date}
          onClose={() => setCreating(null)}
          onSaved={() => {
            setCreating(null);
            load();
          }}
        />
      )}
      {viewing && (
        <BookingDetailModal
          reservation={viewing.reservation}
          facilityName={viewing.facilityName}
          onClose={() => setViewing(null)}
          onChanged={() => {
            setViewing(null);
            load();
          }}
        />
      )}
    </div>
  );
}
