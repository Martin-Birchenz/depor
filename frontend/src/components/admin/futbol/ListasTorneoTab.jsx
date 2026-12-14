import { useCallback, useEffect, useState } from "react";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import {
  getFootballTournaments,
  createFootballTournament,
  updateFootballTournament,
  deleteFootballTournament,
  addPlayerToFootballTournament,
  removePlayerFromFootballTournament,
  addAvailablePlayersToTournament,
  setTournamentJersey,
} from "../../../service/football.service";
import { useToast } from "../../../hooks/useToast";
import { passBadge, divisionLabel, fmtDate } from "./passStatus";

const emptyForm = () => ({
  name: "",
  season: new Date().getFullYear().toString(),
  maxPlayers: 30,
  division: "todas",
  startDate: "",
  endDate: "",
  notes: "",
});

/**
 * Listas de buena fe por torneo. Se arman con el plantel disponible: solo se
 * pueden sumar jugadores con el pase habilitado (de la división del torneo).
 */
export default function ListasTorneoTab({ players, playersVersion }) {
  const { addToast } = useToast();
  const [tournaments, setTournaments] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [playerToAdd, setPlayerToAdd] = useState("");
  const [jerseyInput, setJerseyInput] = useState("");
  const [showOthers, setShowOthers] = useState(false);
  const [busy, setBusy] = useState(false);

  const apply = useCallback((list) => {
    setTournaments(list || []);
    setSelectedId((prev) =>
      (list || []).some((t) => t.id === prev) ? prev : (list?.[0]?.id ?? null),
    );
  }, []);

  const load = useCallback(async () => {
    try {
      apply(await getFootballTournaments());
    } catch {
      addToast("No se pudieron cargar los torneos", "error");
    }
  }, [addToast, apply]);

  // Se recarga también cuando cambian los pases o el plantel (avisos).
  useEffect(() => {
    getFootballTournaments()
      .then(apply)
      .catch(() => addToast("No se pudieron cargar los torneos", "error"))
      .finally(() => setLoading(false));
  }, [addToast, apply, playersVersion]);

  const tournament = tournaments.find((t) => t.id === selectedId) || null;
  const inList = new Set((tournament?.players || []).map((p) => p.player_id));
  const matchesDivision = (p) =>
    !tournament ||
    tournament.division === "todas" ||
    p.division === tournament.division;
  const candidates = players.filter(
    (p) => !inList.has(p.id) && matchesDivision(p),
  );
  const available = candidates.filter((p) => p.pass_status?.available);
  const notAvailable = candidates.filter((p) => !p.pass_status?.available);
  const full =
    tournament && tournament.players.length >= tournament.max_players;
  const room = tournament
    ? tournament.max_players - tournament.players.length
    : 0;

  const openNew = () => {
    setEditing(null);
    setForm(emptyForm());
    setShowModal(true);
  };

  const openEdit = () => {
    setEditing(tournament);
    setForm({
      name: tournament.name,
      season: tournament.season || "",
      maxPlayers: tournament.max_players,
      division: tournament.division || "todas",
      startDate: tournament.start_date || "",
      endDate: tournament.end_date || "",
      notes: tournament.notes || "",
    });
    setShowModal(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      if (editing) {
        await updateFootballTournament(editing.id, form);
        addToast("Torneo actualizado", "success");
      } else {
        const created = await createFootballTournament(form);
        if (created?.id) setSelectedId(created.id);
        addToast(
          "Torneo creado. Ahora sumá jugadores del plantel disponible.",
          "success",
        );
      }
      setShowModal(false);
      await load();
    } catch (err) {
      addToast(
        err.response?.data?.message || "No se pudo guardar el torneo",
        "error",
      );
    }
  };

  const handleDelete = async () => {
    if (
      !window.confirm(`¿Eliminar "${tournament.name}" y su lista de jugadores?`)
    )
      return;
    try {
      await deleteFootballTournament(tournament.id);
      addToast("Torneo eliminado", "success");
      await load();
    } catch {
      addToast("No se pudo eliminar el torneo", "error");
    }
  };

  const handleAddOne = async (e) => {
    e.preventDefault();
    if (!playerToAdd) return;
    try {
      await addPlayerToFootballTournament(tournament.id, {
        playerId: Number(playerToAdd),
        jerseyNumber: jerseyInput ? Number(jerseyInput) : null,
      });
      setPlayerToAdd("");
      setJerseyInput("");
      addToast("Jugador sumado a la lista", "success");
      await load();
    } catch (err) {
      addToast(
        err.response?.data?.message || "No se pudo sumar a la lista",
        "error",
      );
    }
  };

  const handleAddAvailable = async () => {
    const n = Math.min(available.length, room);
    if (
      !window.confirm(
        `¿Sumar ${n} jugador(es) habilitado(s) del plantel a "${tournament.name}"?`,
      )
    )
      return;
    setBusy(true);
    try {
      const result = await addAvailablePlayersToTournament(tournament.id);
      const left = result.leftOut?.length
        ? ` No entraron por cupo: ${result.leftOut.join("; ")}.`
        : "";
      addToast(
        `Se sumaron ${result.added} jugador(es).${left}`,
        result.leftOut?.length ? "warning" : "success",
      );
      await load();
    } catch (err) {
      addToast(
        err.response?.data?.message || "No se pudo sumar el plantel",
        "error",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async (playerId) => {
    try {
      await removePlayerFromFootballTournament(tournament.id, playerId);
      addToast("Jugador quitado de la lista", "success");
      await load();
    } catch {
      addToast("No se pudo quitar de la lista", "error");
    }
  };

  const handleJersey = async (player, value) => {
    const next = value === "" ? null : Number(value);
    if ((player.jersey_number ?? null) === next) return;
    try {
      await setTournamentJersey(tournament.id, player.player_id, next);
      await load();
    } catch (err) {
      addToast(
        err.response?.data?.message || "No se pudo asignar la camiseta",
        "error",
      );
      await load();
    }
  };

  const generatePDF = () => {
    const doc = new jsPDF({
      orientation: "landscape",
      unit: "mm",
      format: "a4",
    });
    const now = new Date();
    doc.setFontSize(15);
    doc.setFont("helvetica", "bold");
    doc.text(
      `Club Deportivo Nogoyá - Lista de Buena Fe: ${tournament.name}`,
      14,
      15,
    );
    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    const fechas =
      tournament.start_date || tournament.end_date
        ? ` | Torneo: ${fmtDate(tournament.start_date)} al ${fmtDate(tournament.end_date)}`
        : "";
    doc.text(
      `Temporada: ${tournament.season || "-"} | División: ${divisionLabel(tournament.division)} | Jugadores: ${tournament.players.length} / ${tournament.max_players}${fechas} | Emitido: ${now.toLocaleDateString("es-AR")}`,
      14,
      21,
    );
    const rows = tournament.players.map((p, idx) => [
      idx + 1,
      p.jersey_number ? `#${p.jersey_number}` : "-",
      `${p.last_name}, ${p.first_name}`,
      p.dni || "-",
      fmtDate(p.birth_date),
      divisionLabel(p.division),
      p.pass_status?.label || "-",
    ]);
    autoTable(doc, {
      startY: 25,
      head: [
        [
          "#",
          "Cam.",
          "Apellido y Nombre",
          "DNI",
          "F. Nac.",
          "División",
          "Pase / Vínculo",
        ],
      ],
      body: rows.length
        ? rows
        : [
            [
              "-",
              "-",
              "Sin jugadores cargados en esta lista",
              "-",
              "-",
              "-",
              "-",
            ],
          ],
      styles: { fontSize: 8, cellPadding: 2 },
      headStyles: {
        fillColor: [20, 20, 20],
        textColor: 255,
        fontStyle: "bold",
      },
    });
    const safe = tournament.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/gi, "_")
      .replace(/^_|_$/g, "");
    doc.save(
      `Lista_${safe || "Torneo"}_${now.toISOString().split("T")[0]}.pdf`,
    );
    if (tournament.warnings_count) {
      addToast(
        `Ojo: ${tournament.warnings_count} jugador(es) de la lista tienen avisos.`,
        "warning",
      );
    }
  };

  if (loading)
    return (
      <div className="text-center text-muted py-5">Cargando torneos...</div>
    );

  return (
    <div>
      <div className="d-flex flex-column flex-md-row justify-content-between align-items-md-center mb-3 gap-2">
        <div className="d-flex flex-wrap gap-2">
          {tournaments.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`btn btn-sm fw-bold ${t.id === selectedId ? "btn-dark" : "btn-outline-dark"}`}
              onClick={() => setSelectedId(t.id)}
            >
              {t.name}{" "}
              <span className="badge bg-light text-dark ms-1">
                {t.players_count}/{t.max_players}
              </span>
              {t.warnings_count > 0 && (
                <span
                  className="badge bg-warning text-dark ms-1"
                  title="Jugadores con avisos"
                >
                  ⚠ {t.warnings_count}
                </span>
              )}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="btn btn-primary btn-sm fw-bold px-3"
          onClick={openNew}
        >
          + Nuevo torneo
        </button>
      </div>

      {!tournament ? (
        <div className="card border-0 shadow-sm p-5 text-center bg-white text-muted">
          <p className="mb-3">
            Todavía no hay torneos. Creá uno (ej. Liga Departamental, Copa) y
            después sumá los jugadores habilitados del plantel.
          </p>
          <div>
            <button
              type="button"
              className="btn btn-dark btn-sm fw-bold"
              onClick={openNew}
            >
              Crear primer torneo
            </button>
          </div>
        </div>
      ) : (
        <div className="card border-0 shadow-sm p-4 bg-white">
          <div className="d-flex flex-column flex-lg-row justify-content-between align-items-lg-start border-bottom pb-3 mb-3 gap-2">
            <div>
              <h5 className="fw-bold mb-1">
                {tournament.name}{" "}
                {tournament.season && (
                  <span className="text-muted fs-6 fw-normal">
                    ({tournament.season})
                  </span>
                )}
              </h5>
              <small className="text-muted">
                División: <strong>{divisionLabel(tournament.division)}</strong>
                {" · "}Cupo:{" "}
                <strong>
                  {tournament.players.length} / {tournament.max_players}
                </strong>
                {(tournament.start_date || tournament.end_date) &&
                  ` · ${fmtDate(tournament.start_date)} al ${fmtDate(tournament.end_date)}`}
                {tournament.notes ? ` · ${tournament.notes}` : ""}
              </small>
            </div>
            <div className="d-flex flex-wrap gap-2">
              <button
                type="button"
                className="btn btn-outline-success btn-sm fw-bold"
                onClick={generatePDF}
              >
                Descargar PDF
              </button>
              <button
                type="button"
                className="btn btn-outline-secondary btn-sm"
                onClick={openEdit}
              >
                Editar
              </button>
              <button
                type="button"
                className="btn btn-outline-danger btn-sm"
                onClick={handleDelete}
              >
                Eliminar
              </button>
            </div>
          </div>

          <div className="bg-light rounded p-3 mb-4">
            <div className="d-flex flex-column flex-md-row justify-content-between align-items-md-center gap-2 mb-3">
              <div className="small">
                <strong>Plantel disponible:</strong> {available.length}{" "}
                jugador(es) habilitado(s)
                {tournament.division !== "todas" &&
                  ` de ${divisionLabel(tournament.division)}`}{" "}
                sin anotar.
                {notAvailable.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-link btn-sm p-0 ms-1 align-baseline"
                    onClick={() => setShowOthers((v) => !v)}
                  >
                    {showOthers ? "Ocultar" : "Ver"} {notAvailable.length} no
                    habilitado(s)
                  </button>
                )}
              </div>
              <button
                type="button"
                className="btn btn-dark btn-sm fw-bold"
                disabled={busy || full || available.length === 0}
                onClick={handleAddAvailable}
              >
                {busy
                  ? "Sumando..."
                  : `+ Sumar plantel disponible (${Math.min(available.length, Math.max(room, 0))})`}
              </button>
            </div>

            <form onSubmit={handleAddOne} className="row g-2 align-items-end">
              <div className="col-12 col-md-7">
                <label className="form-label small fw-bold mb-1">
                  O sumar un jugador habilitado
                </label>
                <select
                  className="form-select form-select-sm"
                  value={playerToAdd}
                  disabled={full}
                  onChange={(e) => setPlayerToAdd(e.target.value)}
                >
                  <option value="">
                    {full ? "La lista está completa" : "Seleccionar jugador..."}
                  </option>
                  {available.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.last_name}, {p.first_name} — DNI {p.dni}
                      {p.pass_status.until
                        ? ` (préstamo hasta ${fmtDate(p.pass_status.until)})`
                        : ""}
                      {!p.insurance_ok ? " · sin seguro activo" : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-6 col-md-2">
                <label className="form-label small fw-bold mb-1">
                  Camiseta
                </label>
                <input
                  type="number"
                  min="1"
                  max="99"
                  placeholder="Ej: 9"
                  className="form-control form-control-sm"
                  value={jerseyInput}
                  onChange={(e) => setJerseyInput(e.target.value)}
                />
              </div>
              <div className="col-6 col-md-3">
                <button
                  type="submit"
                  className="btn btn-outline-dark btn-sm fw-bold w-100"
                  disabled={!playerToAdd || full}
                >
                  + Sumar a la lista
                </button>
              </div>
            </form>

            {showOthers && notAvailable.length > 0 && (
              <div className="mt-3 small">
                <div className="text-muted mb-1">
                  No se pueden anotar hasta regularizar el pase (pestaña Pases):
                </div>
                <ul className="mb-0 ps-3">
                  {notAvailable.map((p) => (
                    <li key={p.id}>
                      {p.last_name}, {p.first_name} —{" "}
                      <span className="text-danger">
                        {p.pass_status?.label}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0">
              <thead className="table-light small text-uppercase">
                <tr>
                  <th style={{ width: 90 }}>Cam.</th>
                  <th>Jugador</th>
                  <th>DNI / Nac.</th>
                  <th>División</th>
                  <th>Pase</th>
                  <th>Avisos</th>
                  <th className="text-end">Acción</th>
                </tr>
              </thead>
              <tbody>
                {tournament.players.length === 0 ? (
                  <tr>
                    <td
                      colSpan="7"
                      className="text-center py-4 text-muted small"
                    >
                      La lista está vacía. Usá “Sumar plantel disponible” o sumá
                      jugadores de a uno.
                    </td>
                  </tr>
                ) : (
                  tournament.players.map((p) => {
                    const badge = passBadge(p.pass_status);
                    return (
                      <tr
                        key={p.player_id}
                        className={p.warnings.length ? "table-warning" : ""}
                      >
                        <td>
                          <input
                            type="number"
                            min="1"
                            max="99"
                            aria-label={`Camiseta de ${p.last_name}`}
                            className="form-control form-control-sm"
                            defaultValue={p.jersey_number ?? ""}
                            key={`${p.player_id}-${p.jersey_number ?? ""}`}
                            onBlur={(e) => handleJersey(p, e.target.value)}
                          />
                        </td>
                        <td className="fw-bold">
                          {p.last_name}, {p.first_name}
                        </td>
                        <td className="small">
                          <div>DNI: {p.dni}</div>
                          <div className="text-muted">
                            Nac: {fmtDate(p.birth_date)}
                          </div>
                        </td>
                        <td>
                          <span className="badge bg-light text-dark border text-uppercase">
                            {divisionLabel(p.division)}
                          </span>
                        </td>
                        <td className="small">
                          <span className={`badge ${badge.cls}`}>
                            {badge.short}
                          </span>
                          <div
                            className="text-muted"
                            style={{ fontSize: "11px" }}
                          >
                            {p.pass_status?.label}
                          </div>
                        </td>
                        <td className="small">
                          {p.warnings.length === 0 ? (
                            <span className="text-success">OK</span>
                          ) : (
                            p.warnings.map((w) => (
                              <div key={w} className="text-danger">
                                {w}
                              </div>
                            ))
                          )}
                        </td>
                        <td className="text-end">
                          <button
                            type="button"
                            className="btn btn-outline-danger btn-sm py-0 px-2"
                            onClick={() => handleRemove(p.player_id)}
                          >
                            Quitar
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showModal && (
        <div
          className="modal fade show d-block"
          tabIndex="-1"
          style={{ backgroundColor: "rgba(0,0,0,0.6)", zIndex: 1050 }}
        >
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow">
              <div className="modal-header bg-black text-white">
                <h5 className="modal-title fw-bold">
                  {editing ? "Editar torneo" : "Nuevo torneo"}
                </h5>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={() => setShowModal(false)}
                ></button>
              </div>
              <form onSubmit={handleSave}>
                <div className="modal-body p-4">
                  <div className="row g-3">
                    <div className="col-8">
                      <label className="form-label small fw-bold">
                        Nombre del torneo *
                      </label>
                      <input
                        required
                        maxLength={120}
                        placeholder="Ej: Liga Departamental, Copa"
                        className="form-control form-control-sm"
                        value={form.name}
                        onChange={(e) =>
                          setForm({ ...form, name: e.target.value })
                        }
                      />
                    </div>
                    <div className="col-4">
                      <label className="form-label small fw-bold">
                        Cupo máximo *
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="60"
                        required
                        className="form-control form-control-sm"
                        value={form.maxPlayers}
                        onChange={(e) =>
                          setForm({ ...form, maxPlayers: e.target.value })
                        }
                      />
                    </div>
                    <div className="col-6">
                      <label className="form-label small fw-bold">
                        División
                      </label>
                      <select
                        className="form-select form-select-sm"
                        value={form.division}
                        onChange={(e) =>
                          setForm({ ...form, division: e.target.value })
                        }
                      >
                        <option value="todas">Todas (Primera y Sub-23)</option>
                        <option value="primera">Primera</option>
                        <option value="sub23">Sub-23</option>
                      </select>
                    </div>
                    <div className="col-6">
                      <label className="form-label small fw-bold">
                        Temporada
                      </label>
                      <input
                        maxLength={20}
                        placeholder="Ej: 2027 / Apertura"
                        className="form-control form-control-sm"
                        value={form.season}
                        onChange={(e) =>
                          setForm({ ...form, season: e.target.value })
                        }
                      />
                    </div>
                    <div className="col-6">
                      <label className="form-label small fw-bold">
                        Empieza
                      </label>
                      <input
                        type="date"
                        className="form-control form-control-sm"
                        value={form.startDate}
                        onChange={(e) =>
                          setForm({ ...form, startDate: e.target.value })
                        }
                      />
                    </div>
                    <div className="col-6">
                      <label className="form-label small fw-bold">
                        Termina
                      </label>
                      <input
                        type="date"
                        min={form.startDate || undefined}
                        className="form-control form-control-sm"
                        value={form.endDate}
                        onChange={(e) =>
                          setForm({ ...form, endDate: e.target.value })
                        }
                      />
                    </div>
                    <div className="col-12">
                      <label className="form-label small fw-bold">
                        Observaciones
                      </label>
                      <input
                        maxLength={255}
                        placeholder="Ej: Lista oficial de la liga"
                        className="form-control form-control-sm"
                        value={form.notes}
                        onChange={(e) =>
                          setForm({ ...form, notes: e.target.value })
                        }
                      />
                    </div>
                    <div className="col-12 small text-muted">
                      Con la fecha de fin, el sistema avisa si un préstamo vence
                      antes de que termine el torneo.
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
                  <button type="submit" className="btn btn-sm btn-dark fw-bold">
                    {editing ? "Guardar cambios" : "Crear torneo"}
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
