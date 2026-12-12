import { useEffect, useState } from "react";
import { NavLink, Navigate, useLocation, useParams } from "react-router-dom";
import { getPublicSettings } from "../../service/settings.service";
import { useMercadoPagoReturn } from "../../hooks/useMercadoPagoReturn";
import MercadoPagoReturnBanner from "../../components/public/pileta/MercadoPagoReturnBanner";
import ColoniaSection from "../../components/public/pileta/ColoniaSection";
import CursosSection from "../../components/public/pileta/CursosSection";
import PiletaLibreSection from "../../components/public/pileta/PiletaLibreSection";

const formatDate = (value) =>
  value ? value.split("-").reverse().join("/") : "";

const PILETA_SECTIONS = [
  {
    key: "colonia",
    label: "Colonia de verano",
    hint: "Para chicos, por turnos",
    Component: ColoniaSection,
  },
  {
    key: "cursos",
    label: "Cursos de natación",
    hint: "Clases todo el año",
    Component: CursosSection,
  },
  {
    key: "libre",
    label: "Pileta libre",
    hint: "Abonos y entradas",
    Component: PiletaLibreSection,
  },
];

// La pileta del club: colonia, cursos de natación y pileta libre en un solo
// lugar. Cada pestaña tiene su propia dirección (/pileta/colonia, etc.).
export default function Pileta() {
  const { section } = useParams();
  const location = useLocation();
  const [config, setConfig] = useState(null);
  const [configError, setConfigError] = useState(false);
  const [mpReturn, setMpReturn] = useMercadoPagoReturn();

  useEffect(() => {
    getPublicSettings()
      .then(setConfig)
      .catch(() => setConfigError(true));
  }, []);

  const current = PILETA_SECTIONS.find((s) => s.key === section);
  if (!current) {
    return <Navigate to={`/pileta/colonia${location.search}`} replace />;
  }
  const { Component } = current;
  const season = config?.pileta;

  return (
    <div className="bg-light min-vh-100 pb-5">
      <header className="pileta-hero text-white">
        <div className="container text-center">
          <p className="pileta-hero__eyebrow mb-2">Club Deportivo Nogoyá</p>
          <h1 className="pileta-hero__title mb-3">Pileta</h1>
          <p className="pileta-hero__lead mx-auto mb-0">
            {season
              ? `Temporada del ${formatDate(season.temporada_inicio)} al ${formatDate(season.temporada_fin)} · ${season.horario}`
              : "Colonia de verano, cursos de natación y pileta libre."}
          </p>
        </div>
      </header>

      <nav className="pileta-tabs" aria-label="Secciones de la pileta">
        <div className="container">
          <ul className="pileta-tabs__list">
            {PILETA_SECTIONS.map((s) => (
              <li key={s.key}>
                <NavLink
                  to={`/pileta/${s.key}`}
                  className={({ isActive }) =>
                    `pileta-tabs__link ${isActive ? "is-active" : ""}`
                  }
                >
                  <span className="pileta-tabs__label">{s.label}</span>
                  <span className="pileta-tabs__hint">{s.hint}</span>
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      </nav>

      <main className="container pt-4" style={{ maxWidth: 1000 }}>
        <MercadoPagoReturnBanner
          state={mpReturn}
          onClose={() => setMpReturn(null)}
        />
        {configError && (
          <div className="alert alert-light border text-center">
            No pudimos cargar precios y cupos en este momento. Probá más tarde o
            consultá en el club.
          </div>
        )}
        <Component config={config} />
      </main>
    </div>
  );
}
