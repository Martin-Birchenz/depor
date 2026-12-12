import { useEffect, useMemo, useState } from "react";
import { getPublicSettings } from "../../service/settings.service";
import {
  getAvailability,
  quoteBooking,
  createOnlineBooking,
} from "../../service/booking.service";
import { useMercadoPagoReturn } from "../../hooks/useMercadoPagoReturn";
import {
  todayAR,
  addDays,
  weekdayShort,
  formatDateAR,
  money,
} from "../../utils/dates";

const SPORT_LABELS = {
  futbol_5: "Fútbol 5",
  tenis: "Tenis",
  padel: "Pádel",
  pelota_paleta: "Pelota Paleta",
};

const errorText = (err, fallback) =>
  err.response?.data?.errors?.map((e) => e.message).join(", ") ||
  err.response?.data?.message ||
  fallback;

function BookingSummary({ booking }) {
  return (
    <ul className="list-unstyled small mb-0">
      <li>
        <strong>{booking.facility}</strong>
      </li>
      <li>
        {weekdayShort(booking.date)} {formatDateAR(booking.date)} de{" "}
        {booking.start} a {booking.end} hs
      </li>
      <li>Total: {money(booking.price)}</li>
    </ul>
  );
}

function ReturnMessage({ state, onClose }) {
  if (!state) return null;
  const booking = state.charge?.booking;
  const map = {
    confirming: ["info", "Confirmando el pago de la seña..."],
    pending: [
      "warning",
      "El pago de la seña quedó pendiente. Si no se acredita en unos minutos, el turno se libera.",
    ],
    unconfirmed: [
      "warning",
      "Pagaste, pero todavía no pudimos confirmarlo. Si no se acredita, comunicate con el club con el número de operación.",
    ],
    failed: [
      "danger",
      "El pago no se completó. El turno se libera en unos minutos; podés volver a intentarlo.",
    ],
  };
  if (state.phase === "approved" && booking) {
    const ok = booking.status === "confirmada";
    return (
      <div
        className={`alert alert-${ok ? "success" : "warning"} d-flex justify-content-between`}
      >
        <div>
          <p className="fw-bold mb-2">
            {ok
              ? "¡Turno confirmado! Seña acreditada."
              : "La seña se acreditó pero el horario ya no estaba disponible. El club se va a comunicar para reprogramar o devolverla."}
          </p>
          <BookingSummary booking={booking} />
          {ok && (
            <p className="small mb-0 mt-2">
              Saldo a pagar en el club: {money(booking.price - booking.deposit)}
            </p>
          )}
        </div>
        <button
          type="button"
          className="btn-close"
          aria-label="Cerrar"
          onClick={onClose}
        />
      </div>
    );
  }
  const [type, text] = map[state.phase] || map.failed;
  return <div className={`alert alert-${type}`}>{text}</div>;
}

function BookingModal({
  facility,
  slot,
  date,
  depositPercent,
  cancellationHours,
  onClose,
  onBooked,
}) {
  const [form, setForm] = useState({
    dni: "",
    fullName: "",
    phone: "",
    email: "",
  });
  const [quote, setQuote] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const dni = form.dni.replace(/\D/g, "");
    if (dni.length < 7) return undefined;
    const t = setTimeout(() => {
      quoteBooking(facility.id, dni)
        .then(setQuote)
        .catch(() => setQuote(null));
    }, 400);
    return () => clearTimeout(t);
  }, [form.dni, facility.id]);

  const visibleQuote = form.dni.replace(/\D/g, "").length >= 7 ? quote : null;
  const price = visibleQuote?.price ?? facility.price;
  const deposit =
    visibleQuote?.deposit ??
    Math.round((facility.price * depositPercent) / 100);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await createOnlineBooking({
        facilityId: facility.id,
        date,
        start: slot.start,
        ...form,
      });
      if (result.checkoutUrl) {
        window.location.href = result.checkoutUrl;
        return;
      }
      onBooked(result);
    } catch (err) {
      setError(errorText(err, "No se pudo reservar el turno."));
      setBusy(false);
    }
  };

  return (
    <div
      className="modal fade show d-block"
      tabIndex="-1"
      role="dialog"
      aria-modal="true"
      aria-labelledby="booking-title"
      style={{ backgroundColor: "rgba(0,0,0,0.6)" }}
    >
      <div className="modal-dialog modal-dialog-centered">
        <form className="modal-content border-0 shadow" onSubmit={handleSubmit}>
          <div className="modal-header bg-black text-white">
            <h2 className="modal-title h5 fw-bold" id="booking-title">
              Reservar {facility.name}
            </h2>
            <button
              type="button"
              className="btn-close btn-close-white"
              aria-label="Cerrar"
              onClick={onClose}
            />
          </div>
          <div className="modal-body p-4">
            <p className="fw-bold mb-3">
              {weekdayShort(date)} {formatDateAR(date)} · {slot.start} a{" "}
              {slot.end} hs
            </p>
            <label className="form-label small fw-bold" htmlFor="bk-dni">
              DNI *
            </label>
            <input
              id="bk-dni"
              inputMode="numeric"
              required
              className="form-control mb-1"
              value={form.dni}
              onChange={(e) => setForm({ ...form, dni: e.target.value })}
            />
            <div className="small mb-3 text-muted">
              {visibleQuote?.isMember ? (
                <span className="text-success">
                  Socio/a al día: precio de socio.
                </span>
              ) : visibleQuote?.memberWithDebt ? (
                "Figurás como socio/a con la cuota vencida: se cobra precio general."
              ) : (
                `Socios al día: ${money(facility.memberPrice)}`
              )}
            </div>
            <label className="form-label small fw-bold" htmlFor="bk-name">
              Nombre y apellido *
            </label>
            <input
              id="bk-name"
              required
              className="form-control mb-3"
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
            />
            <div className="row g-2">
              <div className="col-6">
                <label className="form-label small fw-bold" htmlFor="bk-phone">
                  Teléfono *
                </label>
                <input
                  id="bk-phone"
                  type="tel"
                  required
                  className="form-control"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                />
              </div>
              <div className="col-6">
                <label className="form-label small fw-bold" htmlFor="bk-email">
                  Email
                </label>
                <input
                  id="bk-email"
                  type="email"
                  className="form-control"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </div>
            </div>
            <div className="border rounded p-3 mt-3 small">
              <div className="d-flex justify-content-between">
                <span>Total del turno</span>
                <strong>{money(price)}</strong>
              </div>
              {depositPercent > 0 && (
                <div className="d-flex justify-content-between">
                  <span>Seña ahora ({depositPercent}%)</span>
                  <strong>{money(deposit)}</strong>
                </div>
              )}
              <div className="text-muted mt-1">
                {depositPercent > 0
                  ? "El resto se paga en el club. "
                  : "Se paga en el club. "}
                Cancelaciones con al menos {cancellationHours} h de
                anticipación.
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
              disabled={busy}
            >
              {busy
                ? "Reservando..."
                : depositPercent > 0
                  ? `Pagar seña ${money(deposit)} con Mercado Pago`
                  : "Confirmar reserva"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// Reserva online de canchas. No muestra nada si el club no la habilitó.
export default function OnlineBooking() {
  const [config, setConfig] = useState(null);
  const [sport, setSport] = useState(null);
  const [date, setDate] = useState(todayAR());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState(null);
  const [booked, setBooked] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [mpReturn, setMpReturn] = useMercadoPagoReturn();

  useEffect(() => {
    getPublicSettings()
      .then((s) => {
        setConfig(s.turnos);
        const first = Object.entries(s.turnos?.deportes || {}).find(
          ([, d]) => d.online,
        );
        if (first) setSport(first[0]);
      })
      .catch(() => setConfig(null));
  }, []);

  useEffect(() => {
    if (!config?.reserva_online || !sport) return undefined;
    let active = true;
    // El indicador de carga se activa al cambiar de deporte o fecha.
    Promise.resolve().then(() => active && setLoading(true));
    getAvailability(sport, date)
      .then((d) => active && setData(d))
      .catch(() => active && setData(null))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [config, sport, date, reloadKey]);

  const days = useMemo(() => {
    const total = Math.min(config?.anticipacion_dias || 7, 14);
    const today = todayAR();
    return Array.from({ length: total + 1 }, (_, i) => addDays(today, i));
  }, [config]);

  if (!config?.reserva_online) {
    return mpReturn ? (
      <ReturnMessage state={mpReturn} onClose={() => setMpReturn(null)} />
    ) : null;
  }

  const sports = Object.entries(config.deportes).filter(([, d]) => d.online);

  return (
    <section className="mb-5" aria-labelledby="online-booking-title">
      <ReturnMessage state={mpReturn} onClose={() => setMpReturn(null)} />

      {booked && (
        <div className="alert alert-success d-flex justify-content-between">
          <div>
            <p className="fw-bold mb-2">¡Turno reservado!</p>
            <BookingSummary booking={booked} />
            <p className="small mb-0 mt-2">Se paga en el club.</p>
          </div>
          <button
            type="button"
            className="btn-close"
            aria-label="Cerrar"
            onClick={() => setBooked(null)}
          />
        </div>
      )}

      <div className="card border-0 shadow-sm p-3 p-md-4">
        <h2 id="online-booking-title" className="h4 fw-bold mb-3">
          Reservá online
        </h2>

        <div
          className="d-flex gap-2 flex-wrap mb-3"
          role="tablist"
          aria-label="Disciplina"
        >
          {sports.map(([key]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={sport === key}
              className={`btn btn-sm fw-bold ${sport === key ? "btn-dark" : "btn-outline-dark"}`}
              onClick={() => setSport(key)}
            >
              {SPORT_LABELS[key] || key}
            </button>
          ))}
        </div>

        <div className="d-flex gap-2 overflow-auto pb-2 mb-3" aria-label="Día">
          {days.map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={date === d}
              className={`btn btn-sm flex-shrink-0 ${date === d ? "btn-dark" : "btn-outline-secondary"}`}
              style={{ minWidth: 64 }}
              onClick={() => setDate(d)}
            >
              <div className="small">
                {d === days[0] ? "Hoy" : weekdayShort(d)}
              </div>
              <div className="fw-bold">
                {d.slice(8)}/{d.slice(5, 7)}
              </div>
            </button>
          ))}
        </div>

        {loading && (
          <p className="text-muted small">Buscando horarios libres...</p>
        )}
        {!loading && data && data.facilities.length === 0 && (
          <p className="text-muted small mb-0">
            No hay canchas con reserva online para esta disciplina.
          </p>
        )}
        {!loading &&
          data?.facilities.map((f) => {
            const free = f.slots.filter((s) => s.available);
            return (
              <div key={f.id} className="border-top pt-3 mt-2">
                <div className="d-flex justify-content-between flex-wrap mb-2">
                  <h3 className="h6 fw-bold mb-0">{f.name}</h3>
                  <span className="small text-muted">
                    {data.duration} min · {money(f.price)} · socios{" "}
                    {money(f.memberPrice)}
                  </span>
                </div>
                {free.length === 0 ? (
                  <p className="small text-muted">
                    Sin horarios libres este día.
                  </p>
                ) : (
                  <div className="d-flex flex-wrap gap-2">
                    {free.map((s) => (
                      <button
                        key={s.start}
                        type="button"
                        className="btn btn-outline-success btn-sm fw-bold"
                        onClick={() => setSelected({ facility: f, slot: s })}
                        aria-label={`Reservar ${f.name} a las ${s.start}`}
                      >
                        {s.start}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
      </div>

      {selected && (
        <BookingModal
          facility={selected.facility}
          slot={selected.slot}
          date={date}
          depositPercent={data?.depositPercent || 0}
          cancellationHours={data?.cancellationHours ?? 24}
          onClose={() => setSelected(null)}
          onBooked={(result) => {
            setSelected(null);
            setBooked(result);
            setReloadKey((k) => k + 1);
          }}
        />
      )}
    </section>
  );
}
