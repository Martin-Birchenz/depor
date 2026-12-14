import { useCallback, useEffect, useState } from "react";
import {
  getFootballTransfers,
  createFootballTransfer,
  updateFootballTransfer,
  deleteFootballTransfer,
} from "../../../service/football.service";
import { useToast } from "../../../hooks/useToast";
import { todayAR, addDays } from "../../../utils/dates";
import {
  TRANSFER_TYPES,
  TRANSFER_STATUS,
  divisionLabel,
  fmtDate,
} from "./passStatus";

const emptyForm = {
  playerId: "",
  type: "fichaje",
  otherClub: "",
  startDate: "",
  endDate: "",
  status: "en_tramite",
  notes: "",
};

const NEEDS_CLUB = ["prestamo_entrante", "prestamo_saliente", "baja"];
const HAS_END = ["prestamo_entrante", "prestamo_saliente"];

/**
 * Pases: registro de fichajes, préstamos (entrantes y salientes) y bajas.
 * El estado de cada pase define si el jugador queda habilitado en el plantel.
 */
export default function PasesTab({ players, onChanged }) {
  const { addToast } = useToast();
  const [transfers, setTransfers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("todos");
  const [search, setSearch] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      setTransfers(await getFootballTransfers());
    } catch {
      addToast("No se pudieron cargar los pases", "error");
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    getFootballTransfers()
      .then(setTransfers)
      .catch(() => addToast("No se pudieron cargar los pases", "error"))
      .finally(() => setLoading(false));
  }, [addToast]);

  const refresh = async () => {
    await Promise.all([load(), onChanged?.()]);
  };

  const today = todayAR();
  const in30 = addDays(today, 30);
  const byCode = (code) =>
    players.filter((p) => p.pass_status?.code === code).length;
  const counts = {
    habilitados: byCode("habilitado"),
    tramite: transfers.filter((t) => t.status === "en_tramite").length,
    prestados: byCode("prestado"),
    porVencer: players.filter(
      (p) =>
        p.pass_status?.code === "habilitado" &&
        p.pass_status.until &&
        p.pass_status.until <= in30,
    ).length,
    sinPase: players.filter((p) =>
      ["sin_pase", "vencido"].includes(p.pass_status?.code),
    ).length,
  };

  const filtered = transfers.filter((t) => {
    const matchesStatus = statusFilter === "todos" || t.status === statusFilter;
    const term = search.trim().toLowerCase();
    const matchesSearch =
      !term ||
      `${t.first_name} ${t.last_name}`.toLowerCase().includes(term) ||
      String(t.dni).includes(term) ||
      (t.other_club || "").toLowerCase().includes(term);
    return matchesStatus && matchesSearch;
  });

  const openNew = (playerId = "") => {
    setForm({ ...emptyForm, playerId: playerId ? String(playerId) : "" });
    setShowModal(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await createFootballTransfer({
        ...form,
        playerId: Number(form.playerId),
        otherClub: NEEDS_CLUB.includes(form.type) ? form.otherClub : null,
        endDate: HAS_END.includes(form.type) ? form.endDate : null,
      });
      addToast("Pase registrado", "success");
      setShowModal(false);
      await refresh();
    } catch (err) {
      addToast(
        err.response?.data?.message || "No se pudo registrar el pase",
        "error",
      );
    } finally {
      setSaving(false);
    }
  };

  const changeStatus = async (transfer, status) => {
    try {
      await updateFootballTransfer(transfer.id, {
        status,
        ...(status === "finalizado" && transfer.end_date > today
          ? { endDate: today }
          : {}),
      });
      addToast(
        `Pase marcado como ${TRANSFER_STATUS[status].label.toLowerCase()}`,
        "success",
      );
      await refresh();
    } catch (err) {
      addToast(
        err.response?.data?.message || "No se pudo actualizar el pase",
        "error",
      );
    }
  };

  const remove = async (transfer) => {
    if (
      !window.confirm(
        "¿Eliminar este registro de pase? Usalo solo si se cargó por error.",
      )
    )
      return;
    try {
      await deleteFootballTransfer(transfer.id);
      addToast("Pase eliminado", "success");
      await refresh();
    } catch {
      addToast("No se pudo eliminar el pase", "error");
    }
  };

  const stat = (label, value, hint, cls = "text-dark") => (
    <div className="col-6 col-lg">
      <div className="card border-0 shadow-sm p-3 bg-white h-100">
        <span className="text-muted small fw-bold text-uppercase">{label}</span>
        <h3 className={`fw-bold mt-1 mb-0 ${cls}`}>{value}</h3>
        <small className="text-muted">{hint}</small>
      </div>
    </div>
  );

  return (
    <div>
      <div className="row g-3 mb-4">
        {stat(
          "Habilitados",
          counts.habilitados,
          "Disponibles para listas",
          "text-success",
        )}
        {stat(
          "En trámite",
          counts.tramite,
          "Pases esperando aprobación",
          counts.tramite ? "text-warning" : "text-dark",
        )}
        {stat("Prestados", counts.prestados, "Jugando en otro club")}
        {stat(
          "Vencen en 30 días",
          counts.porVencer,
          "Préstamos por terminar",
          counts.porVencer ? "text-danger" : "text-dark",
        )}
        {stat(
          "Sin pase vigente",
          counts.sinPase,
          "No se pueden anotar",
          counts.sinPase ? "text-danger" : "text-dark",
        )}
      </div>

      <div className="card border-0 shadow-sm p-3 mb-3 bg-white">
        <div className="row g-2 align-items-center">
          <div className="col-12 col-md-5">
            <input
              className="form-control form-control-sm"
              placeholder="Buscar por jugador, DNI o club..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="col-6 col-md-3">
            <select
              className="form-select form-select-sm"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="todos">Todos los estados</option>
              {Object.entries(TRANSFER_STATUS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>
          <div className="col-6 col-md-4 text-md-end">
            <button
              className="btn btn-dark btn-sm fw-bold w-100 w-md-auto px-3"
              onClick={() => openNew()}
            >
              + Registrar pase
            </button>
          </div>
        </div>
      </div>

      <div className="card border-0 shadow-sm overflow-hidden bg-white">
        <div className="table-responsive">
          <table className="table table-hover align-middle mb-0">
            <thead className="table-light small text-uppercase">
              <tr>
                <th className="ps-3">Jugador</th>
                <th>Movimiento</th>
                <th>Otro club</th>
                <th>Vigencia</th>
                <th>Estado</th>
                <th className="text-end pe-3">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="6" className="text-center py-4 text-muted">
                    Cargando pases...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan="6" className="text-center py-5 text-muted">
                    No hay pases con ese filtro.
                  </td>
                </tr>
              ) : (
                filtered.map((t) => {
                  const st = TRANSFER_STATUS[t.status];
                  const isLoan = HAS_END.includes(t.type);
                  return (
                    <tr key={t.id}>
                      <td className="ps-3">
                        <div className="fw-bold">
                          {t.last_name}, {t.first_name}
                        </div>
                        <small className="text-muted">
                          DNI {t.dni} · {divisionLabel(t.division)}
                        </small>
                      </td>
                      <td className="small">
                        {TRANSFER_TYPES[t.type]}
                        {t.notes && (
                          <div
                            className="text-muted"
                            style={{ fontSize: "11px" }}
                          >
                            {t.notes}
                          </div>
                        )}
                      </td>
                      <td className="small">{t.other_club || "-"}</td>
                      <td className="small">
                        {t.start_date ? `Desde ${fmtDate(t.start_date)}` : ""}
                        {isLoan && (
                          <div
                            className={
                              t.end_date &&
                              t.end_date < today &&
                              t.status === "aprobado"
                                ? "text-danger fw-bold"
                                : ""
                            }
                          >
                            {t.end_date
                              ? `Hasta ${fmtDate(t.end_date)}`
                              : "Sin vencimiento"}
                          </div>
                        )}
                        {!t.start_date && !isLoan && "-"}
                      </td>
                      <td>
                        <span className={`badge ${st.cls}`}>{st.label}</span>
                      </td>
                      <td className="text-end pe-3">
                        <div className="d-flex justify-content-end gap-1 flex-wrap">
                          {t.status === "en_tramite" && (
                            <>
                              <button
                                className="btn btn-success btn-sm py-0 px-2"
                                onClick={() => changeStatus(t, "aprobado")}
                              >
                                Aprobar
                              </button>
                              <button
                                className="btn btn-outline-danger btn-sm py-0 px-2"
                                onClick={() => changeStatus(t, "rechazado")}
                              >
                                Rechazar
                              </button>
                            </>
                          )}
                          {t.status === "aprobado" && isLoan && (
                            <button
                              className="btn btn-outline-dark btn-sm py-0 px-2"
                              title={
                                t.type === "prestamo_saliente"
                                  ? "Volvió al club"
                                  : "Terminó el préstamo"
                              }
                              onClick={() => changeStatus(t, "finalizado")}
                            >
                              Finalizar
                            </button>
                          )}
                          <button
                            className="btn btn-outline-secondary btn-sm py-0 px-2"
                            title="Eliminar registro cargado por error"
                            onClick={() => remove(t)}
                          >
                            &times;
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showModal && (
        <div
          className="modal fade show d-block"
          tabIndex="-1"
          style={{ backgroundColor: "rgba(0,0,0,0.6)", zIndex: 1050 }}
        >
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow">
              <div className="modal-header bg-black text-white">
                <h5 className="modal-title fw-bold">Registrar pase</h5>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={() => setShowModal(false)}
                ></button>
              </div>
              <form onSubmit={handleSubmit}>
                <div className="modal-body p-4">
                  <div className="row g-3">
                    <div className="col-12">
                      <label className="form-label small fw-bold">
                        Jugador *
                      </label>
                      <select
                        required
                        className="form-select form-select-sm"
                        value={form.playerId}
                        onChange={(e) =>
                          setForm({ ...form, playerId: e.target.value })
                        }
                      >
                        <option value="">
                          Seleccionar jugador del plantel...
                        </option>
                        {players.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.last_name}, {p.first_name} —{" "}
                            {p.pass_status?.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-12 col-md-7">
                      <label className="form-label small fw-bold">
                        Movimiento *
                      </label>
                      <select
                        className="form-select form-select-sm"
                        value={form.type}
                        onChange={(e) =>
                          setForm({ ...form, type: e.target.value })
                        }
                      >
                        {Object.entries(TRANSFER_TYPES).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-12 col-md-5">
                      <label className="form-label small fw-bold">
                        Estado *
                      </label>
                      <select
                        className="form-select form-select-sm"
                        value={form.status}
                        onChange={(e) =>
                          setForm({ ...form, status: e.target.value })
                        }
                      >
                        <option value="en_tramite">En trámite</option>
                        <option value="aprobado">Aprobado</option>
                      </select>
                    </div>
                    {NEEDS_CLUB.includes(form.type) && (
                      <div className="col-12">
                        <label className="form-label small fw-bold">
                          {form.type === "prestamo_entrante"
                            ? "Club de origen *"
                            : "Club de destino *"}
                        </label>
                        <input
                          required
                          maxLength={120}
                          className="form-control form-control-sm"
                          value={form.otherClub}
                          onChange={(e) =>
                            setForm({ ...form, otherClub: e.target.value })
                          }
                        />
                      </div>
                    )}
                    <div className="col-6">
                      <label className="form-label small fw-bold">Desde</label>
                      <input
                        type="date"
                        className="form-control form-control-sm"
                        value={form.startDate}
                        onChange={(e) =>
                          setForm({ ...form, startDate: e.target.value })
                        }
                      />
                    </div>
                    {HAS_END.includes(form.type) && (
                      <div className="col-6">
                        <label className="form-label small fw-bold">
                          Vence
                        </label>
                        <input
                          type="date"
                          className="form-control form-control-sm"
                          value={form.endDate}
                          min={form.startDate || undefined}
                          onChange={(e) =>
                            setForm({ ...form, endDate: e.target.value })
                          }
                        />
                      </div>
                    )}
                    <div className="col-12">
                      <label className="form-label small fw-bold">
                        Observaciones
                      </label>
                      <input
                        maxLength={255}
                        placeholder="Ej: falta firma de la liga, carta de libertad..."
                        className="form-control form-control-sm"
                        value={form.notes}
                        onChange={(e) =>
                          setForm({ ...form, notes: e.target.value })
                        }
                      />
                    </div>
                    <div className="col-12">
                      <div className="small text-muted bg-light rounded p-2">
                        {form.type === "fichaje" &&
                          "El jugador queda habilitado para el plantel cuando el fichaje está aprobado."}
                        {form.type === "prestamo_entrante" &&
                          "Viene a préstamo: queda habilitado mientras el préstamo esté aprobado y vigente."}
                        {form.type === "prestamo_saliente" &&
                          "Se va a préstamo: deja de estar disponible hasta que vuelva o venza el préstamo."}
                        {form.type === "baja" &&
                          "Deja el club: ya no estará disponible para las listas."}
                      </div>
                    </div>
                  </div>
                </div>
                <div className="modal-footer bg-light">
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-secondary"
                    onClick={() => setShowModal(false)}
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="btn btn-sm btn-dark fw-bold"
                  >
                    {saving ? "Guardando..." : "Registrar pase"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
