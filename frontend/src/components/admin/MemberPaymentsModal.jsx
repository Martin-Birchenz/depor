import { useEffect, useState } from "react";
import {
  getMemberPayments,
  registerManualPayment,
  reconcileMercadoPagoPayment,
} from "../../service/payment.service";

const SOURCE_LABELS = {
  mercadopago: "Mercado Pago",
  secretaria: "Secretaría",
  plan_adelantado: "Plan adelantado",
};

const METHOD_OPTIONS = [
  { value: "efectivo", label: "Efectivo" },
  { value: "transferencia", label: "Transferencia" },
  { value: "debito", label: "Débito" },
  { value: "credito", label: "Crédito" },
  { value: "otro", label: "Otro" },
];

const formatDate = (value) => {
  if (!value) return "—";
  const [y, m, d] = String(value).slice(0, 10).split("-");
  return d ? `${d}/${m}/${y}` : "—";
};

const formatMoney = (value) =>
  `$${Number(value || 0).toLocaleString("es-AR", { maximumFractionDigits: 2 })}`;

// Cobro de cuota en secretaría + historial de pagos del socio + conciliación
// de un pago de Mercado Pago que no se acreditó solo.
export default function MemberPaymentsModal({
  member,
  onClose,
  onPaid,
  addToast,
}) {
  const memberId = member?.idmembers || member?.id;
  const [history, setHistory] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [form, setForm] = useState({
    months: 1,
    amount: "",
    paymentMethod: "efectivo",
    notes: "",
  });
  const [saving, setSaving] = useState(false);
  const [mpId, setMpId] = useState("");
  const [reconciling, setReconciling] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    getMemberPayments(memberId)
      .then((rows) => active && setHistory(rows || []))
      .catch(() => active && setHistory([]))
      .finally(() => active && setLoadingHistory(false));
    return () => {
      active = false;
    };
  }, [memberId, refreshKey]);

  const reload = () => {
    setLoadingHistory(true);
    setRefreshKey((k) => k + 1);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await registerManualPayment(memberId, {
        months: Number(form.months),
        amount: Number(form.amount) || 0,
        paymentMethod: form.paymentMethod,
        notes: form.notes.trim() || null,
      });
      addToast(res.message || "Pago registrado", "success");
      setForm((f) => ({ ...f, amount: "", notes: "" }));
      reload();
      onPaid?.();
    } catch (err) {
      addToast(
        err.response?.data?.errors?.[0]?.message ||
          err.response?.data?.message ||
          "No se pudo registrar el pago",
        "error",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleReconcile = async (e) => {
    e.preventDefault();
    setReconciling(true);
    try {
      const res = await reconcileMercadoPagoPayment(mpId.trim());
      addToast(res.message, res.processed ? "success" : "error");
      if (res.processed) {
        setMpId("");
        reload();
        onPaid?.();
      }
    } catch (err) {
      addToast(
        err.response?.data?.message || "No se pudo consultar el pago",
        "error",
      );
    } finally {
      setReconciling(false);
    }
  };

  const fullName =
    `${member.first_name || ""} ${member.last_name || ""}`.trim();

  return (
    <div
      className="modal fade show d-block"
      tabIndex="-1"
      role="dialog"
      aria-modal="true"
      aria-labelledby="member-payments-title"
      style={{ backgroundColor: "rgba(0,0,0,0.6)" }}
    >
      <div className="modal-dialog modal-dialog-centered modal-lg modal-dialog-scrollable">
        <div className="modal-content border-0 shadow">
          <div className="modal-header bg-black text-white">
            <h5 className="modal-title fw-bold" id="member-payments-title">
              Pagos de cuota · {fullName}
            </h5>
            <button
              type="button"
              className="btn-close btn-close-white"
              aria-label="Cerrar"
              onClick={onClose}
            />
          </div>

          <div className="modal-body p-4">
            <p className="small text-muted mb-3">
              Vence: <strong>{formatDate(member.paid_until)}</strong>
              {member.member_number
                ? ` · Socio N° ${member.member_number}`
                : ""}
            </p>

            <form
              onSubmit={handleSubmit}
              className="border rounded p-3 mb-4 bg-light"
            >
              <h6 className="fw-bold mb-3">Cobrar en secretaría</h6>
              <div className="row g-2">
                <div className="col-6 col-md-2">
                  <label
                    className="form-label small fw-bold"
                    htmlFor="pay-months"
                  >
                    Meses
                  </label>
                  <input
                    id="pay-months"
                    type="number"
                    min="1"
                    max="36"
                    required
                    className="form-control form-control-sm"
                    value={form.months}
                    onChange={(e) =>
                      setForm({ ...form, months: e.target.value })
                    }
                  />
                </div>
                <div className="col-6 col-md-3">
                  <label
                    className="form-label small fw-bold"
                    htmlFor="pay-amount"
                  >
                    Importe cobrado
                  </label>
                  <input
                    id="pay-amount"
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    className="form-control form-control-sm"
                    value={form.amount}
                    onChange={(e) =>
                      setForm({ ...form, amount: e.target.value })
                    }
                  />
                </div>
                <div className="col-6 col-md-3">
                  <label
                    className="form-label small fw-bold"
                    htmlFor="pay-method"
                  >
                    Medio
                  </label>
                  <select
                    id="pay-method"
                    className="form-select form-select-sm"
                    value={form.paymentMethod}
                    onChange={(e) =>
                      setForm({ ...form, paymentMethod: e.target.value })
                    }
                  >
                    {METHOD_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-6 col-md-4">
                  <label
                    className="form-label small fw-bold"
                    htmlFor="pay-notes"
                  >
                    Nota (opcional)
                  </label>
                  <input
                    id="pay-notes"
                    type="text"
                    maxLength={255}
                    className="form-control form-control-sm"
                    value={form.notes}
                    onChange={(e) =>
                      setForm({ ...form, notes: e.target.value })
                    }
                  />
                </div>
              </div>
              <button
                type="submit"
                className="btn btn-dark btn-sm fw-bold mt-3"
                disabled={saving}
              >
                {saving ? "Registrando..." : "Registrar pago y extender cuota"}
              </button>
            </form>

            <form
              onSubmit={handleReconcile}
              className="border rounded p-3 mb-4"
            >
              <h6 className="fw-bold mb-1">
                ¿Pagó por Mercado Pago y no se acreditó?
              </h6>
              <p className="small text-muted mb-2">
                Ingresá el número de operación del comprobante. El sistema lo
                consulta a Mercado Pago y, si está aprobado, lo acredita (nunca
                dos veces).
              </p>
              <div className="input-group input-group-sm">
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="\d+"
                  required
                  aria-label="Número de operación de Mercado Pago"
                  placeholder="Ej: 123456789012"
                  className="form-control"
                  value={mpId}
                  onChange={(e) => setMpId(e.target.value)}
                />
                <button
                  className="btn btn-outline-primary fw-bold"
                  type="submit"
                  disabled={reconciling}
                >
                  {reconciling ? "Consultando..." : "Verificar y acreditar"}
                </button>
              </div>
            </form>

            <h6 className="fw-bold mb-2">Historial</h6>
            {loadingHistory ? (
              <p className="small text-muted">Cargando historial...</p>
            ) : history.length === 0 ? (
              <p className="small text-muted mb-0">
                Todavía no hay pagos registrados en el sistema para este socio.
              </p>
            ) : (
              <div className="table-responsive">
                <table className="table table-sm align-middle small mb-0">
                  <thead className="table-light">
                    <tr>
                      <th>Fecha</th>
                      <th>Origen</th>
                      <th className="text-end">Importe</th>
                      <th className="text-center">Meses</th>
                      <th>Cubre hasta</th>
                      <th>Cargó</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((p) => (
                      <tr key={p.id}>
                        <td>{formatDate(p.created_at)}</td>
                        <td>
                          {SOURCE_LABELS[p.source] || p.source}
                          {p.notes && (
                            <div
                              className="text-muted"
                              style={{ fontSize: 11 }}
                            >
                              {p.notes}
                            </div>
                          )}
                        </td>
                        <td className="text-end">{formatMoney(p.amount)}</td>
                        <td className="text-center">{p.months}</td>
                        <td>{formatDate(p.paid_until_after)}</td>
                        <td>
                          {p.created_by_name ||
                            (p.source === "mercadopago" ? "Online" : "—")}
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
    </div>
  );
}
