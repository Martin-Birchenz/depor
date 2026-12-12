import { lazy, Suspense } from "react";
import { NavLink, Navigate, useParams } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";

const AdminColonia = lazy(() => import("./AdminColonia.jsx"));
const AdminCursos = lazy(() => import("./AdminCursos.jsx"));
const AdminPiletaLibre = lazy(() => import("./AdminPiletaLibre.jsx"));

// Quién ve cada parte de la pileta. El personal de pileta ve todo; los
// profesores (rol "cursos") solo sus cursos.
const SECTIONS = [
  {
    key: "colonia",
    label: "Colonia de verano",
    roles: ["admin", "adminBirchenz", "secretaria", "pileta"],
    Component: AdminColonia,
  },
  {
    key: "cursos",
    label: "Cursos de natación",
    roles: ["admin", "adminBirchenz", "secretaria", "pileta", "cursos"],
    Component: AdminCursos,
  },
  {
    key: "libre",
    label: "Pileta libre",
    roles: ["admin", "adminBirchenz", "secretaria", "pileta"],
    Component: AdminPiletaLibre,
  },
];

export default function AdminPiletaHub() {
  const { section } = useParams();
  const { user } = useAuth();
  const role = user?.role || user?.roleName || "";
  const allowed = SECTIONS.filter((s) => s.roles.includes(role));

  if (allowed.length === 0) return <Navigate to="/admin" replace />;

  const current = allowed.find((s) => s.key === section);
  if (!current) {
    return <Navigate to={`/admin/pileta/${allowed[0].key}`} replace />;
  }
  const { Component } = current;

  return (
    <div className="container-fluid py-2 py-md-3">
      <h1 className="fw-bold mb-1">Pileta</h1>
      <p className="text-muted small mb-3">
        Colonia de verano, cursos de natación y pileta libre.
      </p>

      {allowed.length > 1 && (
        <nav className="admin-section-tabs" aria-label="Secciones de la pileta">
          {allowed.map((s) => (
            <NavLink key={s.key} to={`/admin/pileta/${s.key}`}>
              {s.label}
            </NavLink>
          ))}
        </nav>
      )}

      <Suspense fallback={<p className="text-muted">Cargando...</p>}>
        <Component />
      </Suspense>
    </div>
  );
}
