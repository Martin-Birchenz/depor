import { useEffect, useState } from "react";
import {
  getSettings,
  updateSettings,
  getPublicSettings,
} from "../../service/settings.service";
import { useToast } from "../../hooks/useToast";

const errorText = (err) =>
  err.response?.data?.errors
    ?.map((e) => `${e.field}: ${e.message}`)
    .join(" · ") ||
  err.response?.data?.message ||
  "No se pudo guardar";

function Section({ title, description, saving, onSave, children }) {
  return (
    <form
      className="card border-0 shadow-sm p-4 mb-4"
      onSubmit={(e) => {
        e.preventDefault();
        onSave();
      }}
    >
      <h3 className="h5 fw-bold mb-1">{title}</h3>
      {description && <p className="small text-muted">{description}</p>}
      {children}
      <div>
        <button
          type="submit"
          className="btn btn-dark fw-bold mt-3"
          disabled={saving}
        >
          {saving ? "Guardando..." : "Guardar"}
        </button>
      </div>
    </form>
  );
}

function Field({ label, id, children, className = "col-12 col-md-4" }) {
  return (
    <div className={className}>
      <label className="form-label small fw-bold" htmlFor={id}>
        {label}
      </label>
      {children}
    </div>
  );
}

function Toggle({ id, label, checked, onChange }) {
  return (
    <div className="form-check form-switch">
      <input
        className="form-check-input"
        type="checkbox"
        role="switch"
        id={id}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <label className="form-check-label small" htmlFor={id}>
        {label}
      </label>
    </div>
  );
}

const numOrNull = (v) => (v === "" || v == null ? null : Number(v));

export default function AdminConfiguracion() {
  const { addToast } = useToast();
  const [data, setData] = useState(null);
  const [saving, setSaving] = useState(null);
  const [onlinePayments, setOnlinePayments] = useState(true);

  useEffect(() => {
    getPublicSettings()
      .then((s) => setOnlinePayments(Boolean(s.pagos_online)))
      .catch(() => {});
  }, []);

  useEffect(() => {
    getSettings()
      .then(setData)
      .catch(() => addToast("No se pudo cargar la configuración", "error"));
  }, [addToast]);

  const save = async (section) => {
    setSaving(section);
    try {
      const updated = await updateSettings(section, data[section]);
      setData((d) => ({ ...d, [section]: updated }));
      addToast("Configuración guardada", "success");
    } catch (err) {
      addToast(errorText(err), "error");
    } finally {
      setSaving(null);
    }
  };

  const set = (section, patch) =>
    setData((d) => ({ ...d, [section]: { ...d[section], ...patch } }));

  const setAbono = (index, patch) =>
    set("pileta", {
      abonos: data.pileta.abonos.map((a, i) =>
        i === index ? { ...a, ...patch } : a,
      ),
    });

  const setTurno = (index, patch) =>
    set("colonia", {
      turnos: data.colonia.turnos.map((t, i) =>
        i === index ? { ...t, ...patch } : t,
      ),
    });

  if (!data)
    return (
      <div className="container-fluid py-4 text-muted">
        Cargando configuración...
      </div>
    );

  const { cuota_social: cuota, pileta, colonia, turnos } = data;

  return (
    <div className="container-fluid py-4" style={{ maxWidth: 1100 }}>
      <h2 className="fw-bold mb-1">Configuración</h2>
      <p className="text-muted small mb-4">
        Precios, cupos y temporadas que usan la web y el panel. Los cambios se
        aplican al guardar.
      </p>
      {!onlinePayments && (
        <div className="alert alert-info small">
          <strong>Mercado Pago todavía no está configurado.</strong> Mientras
          tanto la web no ofrece pagos online: abonos, colonia, cursos y turnos
          se cobran en el club, y la seña de turnos no se pide. Todo lo demás
          funciona igual. Cuando el club tenga la cuenta, se cargan las
          credenciales en el servidor y los pagos online se activan solos.
        </div>
      )}

      <Section
        title="Cuota social"
        description="Valor mensual por persona. Si lo dejás vacío se usa el valor configurado en el servidor."
        saving={saving === "cuota_social"}
        onSave={() => save("cuota_social")}
      >
        <div className="row g-3">
          <Field label="Cuota mensual ($)" id="cfg-cuota">
            <input
              id="cfg-cuota"
              type="number"
              min="0"
              className="form-control"
              value={cuota.monto ?? ""}
              onChange={(e) =>
                set("cuota_social", { monto: numOrNull(e.target.value) })
              }
            />
          </Field>
        </div>
      </Section>

      <Section
        title="Pileta libre"
        description="Abonos y temporada. La venta online se habilita solo con los precios confirmados."
        saving={saving === "pileta"}
        onSave={() => save("pileta")}
      >
        {!pileta.precios_confirmados && (
          <div className="alert alert-warning small">
            Los precios cargados son de ejemplo. Confirmalos con la subcomisión
            de pileta y activá &quot;Precios confirmados&quot; para publicarlos
            y vender online.
          </div>
        )}
        <div className="row g-3 mb-3">
          <Field label="Inicio de temporada" id="cfg-pool-start">
            <input
              id="cfg-pool-start"
              type="date"
              required
              className="form-control"
              value={pileta.temporada_inicio}
              onChange={(e) =>
                set("pileta", { temporada_inicio: e.target.value })
              }
            />
          </Field>
          <Field label="Fin de temporada" id="cfg-pool-end">
            <input
              id="cfg-pool-end"
              type="date"
              required
              className="form-control"
              value={pileta.temporada_fin}
              onChange={(e) => set("pileta", { temporada_fin: e.target.value })}
            />
          </Field>
          <Field label="Horario (se muestra en la web)" id="cfg-pool-hours">
            <input
              id="cfg-pool-hours"
              className="form-control"
              maxLength={150}
              value={pileta.horario}
              onChange={(e) => set("pileta", { horario: e.target.value })}
            />
          </Field>
        </div>
        <div className="d-flex gap-4 flex-wrap mb-3">
          <Toggle
            id="cfg-pool-confirmed"
            label="Precios confirmados"
            checked={pileta.precios_confirmados}
            onChange={(v) => set("pileta", { precios_confirmados: v })}
          />
          <Toggle
            id="cfg-pool-online"
            label="Venta online con Mercado Pago"
            checked={pileta.venta_online}
            onChange={(v) => set("pileta", { venta_online: v })}
          />
        </div>
        <div className="table-responsive">
          <table className="table table-sm align-middle small">
            <thead className="table-light">
              <tr>
                <th>Nombre</th>
                <th>Entradas</th>
                <th>Días de validez</th>
                <th>Precio socio ($)</th>
                <th>Precio no socio ($)</th>
                <th>Activo</th>
              </tr>
            </thead>
            <tbody>
              {pileta.abonos.map((a, i) => (
                <tr key={a.tipo}>
                  <td>
                    <input
                      className="form-control form-control-sm"
                      aria-label={`Nombre del abono ${a.tipo}`}
                      value={a.nombre}
                      onChange={(e) => setAbono(i, { nombre: e.target.value })}
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      min="1"
                      placeholder="Libre"
                      className="form-control form-control-sm"
                      aria-label={`Entradas de ${a.nombre}`}
                      value={a.entradas ?? ""}
                      onChange={(e) =>
                        setAbono(i, { entradas: numOrNull(e.target.value) })
                      }
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      min="1"
                      placeholder="Temporada"
                      className="form-control form-control-sm"
                      aria-label={`Días de validez de ${a.nombre}`}
                      value={a.dias_validez ?? ""}
                      onChange={(e) =>
                        setAbono(i, { dias_validez: numOrNull(e.target.value) })
                      }
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      min="0"
                      required
                      className="form-control form-control-sm"
                      aria-label={`Precio socio de ${a.nombre}`}
                      value={a.precio_socio}
                      onChange={(e) =>
                        setAbono(i, { precio_socio: Number(e.target.value) })
                      }
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      min="0"
                      required
                      className="form-control form-control-sm"
                      aria-label={`Precio no socio de ${a.nombre}`}
                      value={a.precio_no_socio}
                      onChange={(e) =>
                        setAbono(i, { precio_no_socio: Number(e.target.value) })
                      }
                    />
                  </td>
                  <td>
                    <input
                      type="checkbox"
                      className="form-check-input"
                      aria-label={`${a.nombre} activo`}
                      checked={a.activo}
                      onChange={(e) =>
                        setAbono(i, { activo: e.target.checked })
                      }
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="small text-muted mb-0">
          Entradas vacío = ingreso libre. Días vacío = válido hasta el fin de
          temporada.
        </p>
      </Section>

      <Section
        title="Colonia de verano"
        description="Cupos por turno, precios y edades. Con el turno completo, las inscripciones nuevas quedan en lista de espera."
        saving={saving === "colonia"}
        onSave={() => save("colonia")}
      >
        {!colonia.precios_confirmados && (
          <div className="alert alert-warning small">
            Los precios cargados son de ejemplo. Activá &quot;Precios
            confirmados&quot; para publicarlos y cobrar la inscripción online.
          </div>
        )}
        <div className="row g-3 mb-3">
          <Field label="Inicio" id="cfg-camp-start">
            <input
              id="cfg-camp-start"
              type="date"
              required
              className="form-control"
              value={colonia.fecha_inicio}
              onChange={(e) => set("colonia", { fecha_inicio: e.target.value })}
            />
          </Field>
          <Field label="Fin" id="cfg-camp-end">
            <input
              id="cfg-camp-end"
              type="date"
              required
              className="form-control"
              value={colonia.fecha_fin}
              onChange={(e) => set("colonia", { fecha_fin: e.target.value })}
            />
          </Field>
          <Field label="Edades (mín. – máx.)" id="cfg-camp-age-min">
            <div className="input-group">
              <input
                id="cfg-camp-age-min"
                type="number"
                min="0"
                max="18"
                className="form-control"
                value={colonia.edad_minima}
                onChange={(e) =>
                  set("colonia", { edad_minima: Number(e.target.value) })
                }
              />
              <input
                type="number"
                min="0"
                max="18"
                aria-label="Edad máxima"
                className="form-control"
                value={colonia.edad_maxima}
                onChange={(e) =>
                  set("colonia", { edad_maxima: Number(e.target.value) })
                }
              />
            </div>
          </Field>
          <Field label="Precio socio ($)" id="cfg-camp-member">
            <input
              id="cfg-camp-member"
              type="number"
              min="0"
              className="form-control"
              value={colonia.precio_socio}
              onChange={(e) =>
                set("colonia", { precio_socio: Number(e.target.value) })
              }
            />
          </Field>
          <Field label="Precio no socio ($)" id="cfg-camp-nonmember">
            <input
              id="cfg-camp-nonmember"
              type="number"
              min="0"
              className="form-control"
              value={colonia.precio_no_socio}
              onChange={(e) =>
                set("colonia", { precio_no_socio: Number(e.target.value) })
              }
            />
          </Field>
        </div>
        <div className="row g-3 mb-3">
          {colonia.turnos.map((t, i) => (
            <div className="col-12 col-md-6" key={t.clave}>
              <div className="border rounded p-3">
                <div className="fw-bold small mb-2">Turno {t.clave}</div>
                <div className="row g-2">
                  <div className="col-5">
                    <input
                      className="form-control form-control-sm"
                      aria-label={`Nombre del turno ${t.clave}`}
                      value={t.nombre}
                      onChange={(e) => setTurno(i, { nombre: e.target.value })}
                    />
                  </div>
                  <div className="col-4">
                    <input
                      className="form-control form-control-sm"
                      aria-label={`Horario del turno ${t.clave}`}
                      value={t.horario}
                      onChange={(e) => setTurno(i, { horario: e.target.value })}
                    />
                  </div>
                  <div className="col-3">
                    <input
                      type="number"
                      min="0"
                      className="form-control form-control-sm"
                      aria-label={`Cupo del turno ${t.clave}`}
                      value={t.cupo}
                      onChange={(e) =>
                        setTurno(i, { cupo: Number(e.target.value) })
                      }
                    />
                  </div>
                </div>
                <div className="small text-muted mt-1">
                  Nombre · horario · cupo
                </div>
              </div>
            </div>
          ))}
        </div>
        <div className="d-flex gap-4 flex-wrap">
          <Toggle
            id="cfg-camp-open"
            label="Inscripción online abierta"
            checked={colonia.inscripcion_abierta}
            onChange={(v) => set("colonia", { inscripcion_abierta: v })}
          />
          <Toggle
            id="cfg-camp-confirmed"
            label="Precios confirmados"
            checked={colonia.precios_confirmados}
            onChange={(v) => set("colonia", { precios_confirmados: v })}
          />
          <Toggle
            id="cfg-camp-online"
            label="Cobro online con Mercado Pago"
            checked={colonia.pago_online}
            onChange={(v) => set("colonia", { pago_online: v })}
          />
        </div>
      </Section>

      <Section
        title="Turnos de canchas"
        description="Reglas para la futura reserva online. Seña 0% = se reserva sin pagar por adelantado."
        saving={saving === "turnos"}
        onSave={() => save("turnos")}
      >
        <div className="row g-3">
          <Field label="Seña al reservar (%)" id="cfg-deposit">
            <input
              id="cfg-deposit"
              type="number"
              min="0"
              max="100"
              className="form-control"
              value={turnos.sena_porcentaje}
              onChange={(e) =>
                set("turnos", { sena_porcentaje: Number(e.target.value) })
              }
            />
          </Field>
          <Field
            label="Cancelación sin cargo hasta (horas antes)"
            id="cfg-cancel"
          >
            <input
              id="cfg-cancel"
              type="number"
              min="0"
              max="168"
              className="form-control"
              value={turnos.cancelacion_horas}
              onChange={(e) =>
                set("turnos", { cancelacion_horas: Number(e.target.value) })
              }
            />
          </Field>
        </div>
      </Section>
    </div>
  );
}
