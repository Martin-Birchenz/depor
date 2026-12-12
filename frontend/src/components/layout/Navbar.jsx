import { Link, NavLink } from "react-router-dom";
import logo from "../../assets/logo-deportivo.png";
import { useState } from "react";
import ModalPagarCuota from "../public/ModalPagarCuota.jsx";

export default function Navbar() {
  const [showPagarCuota, setShowPagarCuota] = useState(false);

  return (
    <nav className="navbar navbar-expand-lg navbar-dark bg-black sticky-top border-bottom border-dark">
      <div className="container">
        <Link to="/" className="navbar-brand fw-bold d-flex align-items-center">
          <img
            src={logo}
            alt="Escudo Oficial Club Deportivo Nogoyá"
            width="45"
            className="me-2"
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
          />
          DEPORTIVO NOGOYÁ
        </Link>

        <button
          className="navbar-toggler"
          type="button"
          data-bs-toggle="collapse"
          data-bs-target="#navbarNav"
          aria-controls="navbarNav"
          aria-expanded="false"
          aria-label="Toggle navigation"
        >
          <span className="navbar-toggler-icon"></span>
        </button>

        <div className="collapse navbar-collapse" id="navbarNav">
          <ul className="navbar-nav ms-auto align-items-center">
            <li className="nav-item">
              <NavLink
                to="/"
                className={({ isActive }) =>
                  `nav-link ${isActive ? "active text-white" : ""}`
                }
              >
                Inicio
              </NavLink>
            </li>
            <li className="nav-item">
              <NavLink
                to="/deportes"
                className={({ isActive }) =>
                  `nav-link ${isActive ? "active text-white" : ""}`
                }
              >
                Deportes
              </NavLink>
            </li>
            <li className="nav-item">
              <NavLink
                to="/historia"
                className={({ isActive }) =>
                  `nav-link ${isActive ? "active text-white" : ""}`
                }
              >
                Historia
              </NavLink>
            </li>
            <li className="nav-item">
              <NavLink
                to="/indumentaria"
                className={({ isActive }) =>
                  `nav-link ${isActive ? "active text-white" : ""}`
                }
              >
                Indumentaria
              </NavLink>
            </li>
            <li className="nav-item">
              <NavLink
                to="/colonia"
                className={({ isActive }) =>
                  `nav-link ${isActive ? "active text-white" : ""}`
                }
              >
                Colonia
              </NavLink>
            </li>
            <li className="nav-item">
              <NavLink
                to="/pileta"
                className={({ isActive }) =>
                  `nav-link ${isActive ? "active text-white" : ""}`
                }
              >
                Pileta
              </NavLink>
            </li>
            <li className="nav-item">
              <NavLink
                to="/cursos"
                className={({ isActive }) =>
                  `nav-link ${isActive ? "active text-white" : ""}`
                }
              >
                Cursos
              </NavLink>
            </li>
            <li className="nav-item">
              <NavLink className="nav-link" to="/turnos">
                Turnos
              </NavLink>
            </li>
            <li className="nav-item">
              <Link
                to="/socios"
                className="btn btn-outline-light ms-lg-3 my-2 my-lg-0"
              >
                Hacete socio
              </Link>
            </li>
            <li className="nav-item">
              <button
                type="button"
                className="btn btn-light fw-bold text-dark ms-lg-2 my-2 my-lg-0"
                onClick={() => setShowPagarCuota(true)}
              >
                Pagar cuota
              </button>
            </li>

            <li className="nav-item">
              <Link
                to="/admin/login"
                className="nav-link text-secondary ms-lg-2 small"
              >
                Acceso Personal
              </Link>
            </li>
          </ul>
        </div>
      </div>
      <ModalPagarCuota
        show={showPagarCuota}
        onClose={() => setShowPagarCuota(false)}
      />
    </nav>
  );
}
