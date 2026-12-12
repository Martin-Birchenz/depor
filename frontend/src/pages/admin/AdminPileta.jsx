import { useCallback, useEffect, useRef, useState } from "react";
import {
  checkInPass,
  sellPass,
  listPasses,
  annulPass,
  getPoolSummary,
  quotePass,
} from "../../service/pool.service";
import { getSettings } from "../../service/settings.service";
import { useToast } from "../../hooks/useToast";
import PassCard from "../../components/public/PassCard";

const money = (n) => `$${Number(n || 0).toLocaleString("es-AR")}`;
const formatDate = (v) =>
  v ? String(v).slice(0, 10).split("-").reverse().join("/") : "—";
const formatTime = (v) =>
  v
    ? new Date(v).toLocaleTimeString("es-AR", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "America/Argentina/Buenos_Aires",
      })
    : "";

const SOURCE_LABELS = {
  efectivo: "Efectivo",
  transferencia: "Transferencia",
  debito: "Débito",
  credito: "Crédito",
  mercadopago: "Mercado Pago (online)",
  mercadopago_qr: "Mercado Pago (QR)",
  sin_cargo: "Sin cargo",
};

const STATUS_BADGE = {
  activo: "bg-success",
  pendiente_pago: "bg-warning text-dark",
  anulado: "bg-secondary",
};

const errorText = (err, fallback) =>
  err.response?.data?.errors?.map((e) => e.message).join(", ") ||
  err.response?.data?.message ||
  fallback;

// Pestaña "Ingreso": pensada para un lector de QR (que escribe el código y
// presiona Enter) o para tipear el DNI.
function CheckInTab({ onChange }) {
  const { addToast } = useToast();
  const [identifier, setIdentifier] = useState("");
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!identifier.trim()) return;
    setBusy(true);
    try {
      const res = await checkInPass(identifier.trim());
      setResult(res);
      onChange?.();
    } catch (err) {
      addToast(errorText(err, "No se pudo registrar el ingreso"), "error");
    } finally {
      setBusy(false);
      setIdentifier("");
      inputRef.current?.focus();
    }
  };

  const pass = result?.pass;
  return (
    <div className="row g-4">
      <div className="col-12 col-lg-6">
        <form onSubmit={handleSubmit} className="card border-0 shadow-sm p-4">
          <label className="form-label fw-bold" htmlFor="checkin-input">
            Escaneá el QR o escribí el código / DNI
          </label>
          <input
            id="checkin-input"
            ref={inputRef}
            className="form-control form-control-lg text-uppercase font-monospace"
            autoComplete="off"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder="Código o DNI"
          />
          <button
            className="btn btn-dark fw-bold mt-3"
            type="submit"
            disabled={busy}
          >
            {busy ? "Verificando..." : "Registrar ingreso"}
          </button>
        </form>
      </div>
      <div className="col-12 col-lg-6" aria-live="polite">
        {result && (
          <div
            className={`card border-0 shadow-sm p-4 ${result.allowed ? "border-start border-5 border-success" : "border-start border-5 border-danger"}`}
          >
            <div
              className={`fs-4 fw-bold ${result.allowed ? "text-success" : "text-danger"}`}
            >
              {result.allowed ? "✓ Puede ingresar" : "✗ No puede ingresar"}
            </div>
            {!result.allowed && <p className="mb-2">{result.reason}</p>}
            {result.reentry && <p className="small mb-2">{result.message}</p>}
            {pass && (
              <div className="d-flex gap-3 align-items-center mt-2">
                {result.photoUrl && (
                  <img
                    src={result.photoUrl}
                    alt={`Foto de ${pass.holder_name}`}
                    width="72"
                    height="72"
                    className="rounded object-fit-cover"
                  />
                )}
                <div className="small">
                  <div className="fw-bold fs-6">{pass.holder_name}</div>
                  <div>
                    DNI {pass.holder_dni} · {pass.pass_name}
                    {pass.is_member ? " · socio" : ""}
                  </div>
                  <div>
                    {pass.entries_left == null
                      ? `Ingreso libre hasta el ${formatDate(pass.valid_until)}`
                      : `Le quedan ${pass.entries_left} entrada(s) · vence ${formatDate(pass.valid_until)}`}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function SellTab({ abonos, onSold }) {
  const { addToast } = useToast();
  const [form, setForm] = useState({
    tipo: abonos[0]?.tipo || "",
    dni: "",
    fullName: "",
    phone: "",
    email: "",
    paymentMethod: "efectivo",
  });
  const [quote, setQuote] = useState(null);
  const [sold, setSold] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const dni = form.dni.replace(/\D/g, "");
    if (dni.length < 7 || !form.tipo) return undefined;
    const t = setTimeout(() => {
      quotePass(form.tipo, dni)
        .then(setQuote)
        .catch(() => setQuote(null));
    }, 300);
    return () => clearTimeout(t);
  }, [form.dni, form.tipo]);

  const visibleQuote = form.dni.replace(/\D/g, "").length >= 7 ? quote : null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await sellPass(form);
      setSold({
        ...res,
        name: abonos.find((a) => a.tipo === form.tipo)?.nombre,
        holderName: form.fullName,
      });
      addToast(`Abono vendido: ${money(res.price)}`, "success");
      setForm((f) => ({ ...f, dni: "", fullName: "", phone: "", email: "" }));
      onSold?.();
    } catch (err) {
      addToast(errorText(err, "No se pudo vender el abono"), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="row g-4">
      <div className="col-12 col-lg-6">
        <form onSubmit={handleSubmit} className="card border-0 shadow-sm p-4">
          <div className="row g-3">
            <div className="col-12">
              <label className="form-label small fw-bold" htmlFor="sell-type">
                Abono
              </label>
              <select
                id="sell-type"
                className="form-select"
                value={form.tipo}
                onChange={(e) => setForm({ ...form, tipo: e.target.value })}
              >
                {abonos.map((a) => (
                  <option key={a.tipo} value={a.tipo}>
                    {a.nombre} — socio {money(a.precio_socio)} / no socio{" "}
                    {money(a.precio_no_socio)}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-6">
              <label className="form-label small fw-bold" htmlFor="sell-dni">
                DNI
              </label>
              <input
                id="sell-dni"
                required
                inputMode="numeric"
                className="form-control"
                value={form.dni}
                onChange={(e) => setForm({ ...form, dni: e.target.value })}
              />
            </div>
            <div className="col-6">
              <label className="form-label small fw-bold" htmlFor="sell-method">
                Cobro
              </label>
              <select
                id="sell-method"
                className="form-select"
                value={form.paymentMethod}
                onChange={(e) =>
                  setForm({ ...form, paymentMethod: e.target.value })
                }
              >
                <option value="efectivo">Efectivo</option>
                <option value="transferencia">Transferencia</option>
                <option value="debito">Débito</option>
                <option value="credito">Crédito</option>
                <option value="mercadopago_qr">Mercado Pago (QR)</option>
              </select>
            </div>
            <div className="col-12">
              <label className="form-label small fw-bold" htmlFor="sell-name">
                Nombre y apellido
              </label>
              <input
                id="sell-name"
                required
                className="form-control"
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              />
            </div>
            <div className="col-6">
              <label className="form-label small fw-bold" htmlFor="sell-phone">
                Teléfono
              </label>
              <input
                id="sell-phone"
                type="tel"
                className="form-control"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </div>
            <div className="col-6">
              <label className="form-label small fw-bold" htmlFor="sell-email">
                Email
              </label>
              <input
                id="sell-email"
                type="email"
                className="form-control"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </div>
          </div>
          {visibleQuote && (
            <div
              className={`alert ${visibleQuote.isMember ? "alert-success" : "alert-light border"} small mt-3 mb-0`}
            >
              {visibleQuote.isMember
                ? "Socio/a al día: "
                : visibleQuote.memberWithDebt
                  ? "Socio/a con cuota vencida (se cobra precio no socio): "
                  : "No socio: "}
              <strong>{money(visibleQuote.price)}</strong>
            </div>
          )}
          <button
            type="submit"
            className="btn btn-dark fw-bold mt-3"
            disabled={busy}
          >
            {busy
              ? "Registrando..."
              : `Cobrar ${visibleQuote ? money(visibleQuote.price) : ""} y emitir abono`}
          </button>
        </form>
      </div>
      <div className="col-12 col-lg-6">
        {sold?.code && (
          <PassCard
            pass={{
              code: sold.code,
              name: sold.name,
              holderName: sold.holderName,
              validFrom: sold.validFrom,
              validUntil: sold.validUntil,
              entriesTotal: abonos.find((a) => a.nombre === sold.name)
                ?.entradas,
            }}
          />
        )}
      </div>
    </div>
  );
}

function PassesTab({ refreshKey }) {
  const { addToast } = useToast();
  const [rows, setRows] = useState([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    const t = setTimeout(() => {
      listPasses({ search: search || undefined, status: status || undefined })
        .then((data) => active && setRows(data || []))
        .catch(
          () => active && addToast("No se pudieron cargar los abonos", "error"),
        )
        .finally(() => active && setLoading(false));
    }, 300);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [search, status, reload, refreshKey, addToast]);

  const handleAnnul = async (pass) => {
    try {
      await annulPass(pass.id);
      addToast("Abono anulado", "success");
      setReload((r) => r + 1);
    } catch (err) {
      addToast(errorText(err, "No se pudo anular"), "error");
    }
  };

  return (
    <div className="card border-0 shadow-sm p-3">
      <div className="d-flex gap-2 mb-3 flex-wrap">
        <input
          className="form-control w-auto flex-grow-1"
          placeholder="Buscar por nombre, DNI o código"
          aria-label="Buscar abonos"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="form-select w-auto"
          aria-label="Filtrar por estado"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">Todos</option>
          <option value="activo">Activos</option>
          <option value="pendiente_pago">Pendientes de pago</option>
          <option value="anulado">Anulados</option>
        </select>
      </div>
      {loading ? (
        <p className="text-muted small">Cargando...</p>
      ) : rows.length === 0 ? (
        <p className="text-muted small mb-0">No hay abonos para mostrar.</p>
      ) : (
        <div className="table-responsive">
          <table className="table table-sm align-middle small">
            <thead className="table-light">
              <tr>
                <th>Código</th>
                <th>Titular</th>
                <th>Abono</th>
                <th className="text-end">Precio</th>
                <th>Vigencia</th>
                <th>Entradas</th>
                <th>Estado</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id}>
                  <td className="font-monospace">{p.code}</td>
                  <td>
                    {p.holder_name}
                    <div className="text-muted">
                      DNI {p.holder_dni}
                      {p.is_member ? " · socio" : ""}
                    </div>
                  </td>
                  <td>{p.pass_name}</td>
                  <td className="text-end">{money(p.price)}</td>
                  <td>
                    {p.valid_from
                      ? `${formatDate(p.valid_from)} – ${formatDate(p.valid_until)}`
                      : "—"}
                  </td>
                  <td>
                    {p.entries_total == null
                      ? `${p.entries_used} (libre)`
                      : `${p.entries_used}/${p.entries_total}`}
                  </td>
                  <td>
                    <span
                      className={`badge ${STATUS_BADGE[p.status] || "bg-light"}`}
                    >
                      {p.status.replace("_", " ")}
                    </span>
                  </td>
                  <td>
                    {p.status !== "anulado" && (
                      <button
                        type="button"
                        className="btn btn-outline-danger btn-sm py-0"
                        onClick={() => handleAnnul(p)}
                      >
                        Anular
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default function AdminPileta() {
  const { addToast } = useToast();
  const [tab, setTab] = useState("ingreso");
  const [summary, setSummary] = useState(null);
  const [abonos, setAbonos] = useState([]);
  const [refreshKey, setRefreshKey] = useState(0);

  const loadSummary = useCallback(() => {
    getPoolSummary()
      .then(setSummary)
      .catch(() => addToast("No se pudo cargar el resumen del día", "error"));
  }, [addToast]);

  useEffect(() => {
    loadSummary();
    getSettings()
      .then((s) => setAbonos((s.pileta?.abonos || []).filter((a) => a.activo)))
      .catch(() => {});
  }, [loadSummary]);

  const changed = () => {
    loadSummary();
    setRefreshKey((k) => k + 1);
  };

  const tabs = [
    ["ingreso", "Ingreso"],
    ["venta", "Vender abono"],
    ["abonos", "Abonos"],
    ["hoy", "Resumen del día"],
  ];

  return (
    <div className="container-fluid py-4">
      <div className="d-flex flex-column flex-md-row justify-content-between align-items-md-center mb-4 gap-3">
        <div>
          <h2 className="fw-bold mb-1">Pileta libre</h2>
          <span className="text-muted small">
            Control de ingreso, venta de abonos y caja del día
          </span>
        </div>
        {summary && (
          <div className="d-flex gap-3">
            <div className="text-center">
              <div className="fs-4 fw-bold">{summary.people}</div>
              <div className="small text-muted">ingresos hoy</div>
            </div>
            <div className="text-center">
              <div className="fs-4 fw-bold">{money(summary.sales.total)}</div>
              <div className="small text-muted">
                {summary.sales.count} ventas hoy
              </div>
            </div>
          </div>
        )}
      </div>

      <ul className="nav nav-pills mb-4 gap-2" role="tablist">
        {tabs.map(([key, label]) => (
          <li className="nav-item" key={key}>
            <button
              type="button"
              role="tab"
              aria-selected={tab === key}
              className={`nav-link fw-bold ${tab === key ? "active bg-dark" : "text-dark"}`}
              onClick={() => setTab(key)}
            >
              {label}
            </button>
          </li>
        ))}
      </ul>

      {tab === "ingreso" && <CheckInTab onChange={changed} />}
      {tab === "venta" &&
        (abonos.length ? (
          <SellTab abonos={abonos} onSold={changed} />
        ) : (
          <p className="text-muted">
            No hay abonos activos. Configuralos en Configuración.
          </p>
        ))}
      {tab === "abonos" && <PassesTab refreshKey={refreshKey} />}
      {tab === "hoy" && summary && (
        <div className="row g-4">
          <div className="col-12 col-lg-4">
            <div className="card border-0 shadow-sm p-3">
              <h3 className="h6 fw-bold">
                Caja de pileta ({formatDate(summary.date)})
              </h3>
              {summary.sales.bySource.length === 0 ? (
                <p className="small text-muted mb-0">Sin ventas hoy.</p>
              ) : (
                <table className="table table-sm small mb-0">
                  <tbody>
                    {summary.sales.bySource.map((s) => (
                      <tr key={s.payment_source || "otro"}>
                        <td>
                          {SOURCE_LABELS[s.payment_source] || s.payment_source}
                        </td>
                        <td className="text-end">{s.cantidad}</td>
                        <td className="text-end fw-bold">{money(s.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
          <div className="col-12 col-lg-8">
            <div className="card border-0 shadow-sm p-3">
              <h3 className="h6 fw-bold">Ingresos de hoy</h3>
              {summary.entries.length === 0 ? (
                <p className="small text-muted mb-0">
                  Todavía no ingresó nadie.
                </p>
              ) : (
                <div className="table-responsive">
                  <table className="table table-sm small mb-0">
                    <thead className="table-light">
                      <tr>
                        <th>Hora</th>
                        <th>Persona</th>
                        <th>Abono</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {summary.entries.map((e) => (
                        <tr key={e.id}>
                          <td>{formatTime(e.entered_at)}</td>
                          <td>
                            {e.holder_name}{" "}
                            <span className="text-muted">({e.holder_dni})</span>
                          </td>
                          <td>
                            {e.pass_name}
                            {e.is_member ? " · socio" : ""}
                          </td>
                          <td>
                            {e.counted ? (
                              ""
                            ) : (
                              <span className="badge bg-light text-dark">
                                reingreso
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
