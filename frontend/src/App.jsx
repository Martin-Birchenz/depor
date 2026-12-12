import {
  BrowserRouter,
  Routes,
  Route,
  Outlet,
  Navigate,
} from "react-router-dom";
import { lazy, Suspense } from "react";
import { AuthProvider } from "./context/AuthContext";

import Navbar from "./components/layout/Navbar";
import Footer from "./components/layout/Footer";
import ProtectedRoute from "./components/admin/ProtectedRoute.jsx";
import AdminLayout from "./components/admin/AdminLayout";
import ScrollToTop from "./components/common/ScrollTop";
import RedirectKeepingQuery from "./components/common/RedirectKeepingQuery";

import Home from "./pages/public/Home";
import Indumentaria from "./pages/public/Indumentaria";
import Socios from "./pages/public/Socios";
import Historia from "./pages/public/Historia";
import Deportes from "./pages/public/Deportes";
import Contacto from "./pages/public/Contacto";
import Turnos from "./pages/public/Turnos";

// El panel de administración (y librerías pesadas como jsPDF) se cargan solo
// cuando se entra al panel: la web pública baja bastante menos JavaScript.
const Login = lazy(() => import("./components/admin/Login"));
const Dashboard = lazy(() => import("./components/admin/Dashboard"));
const AdminSocios = lazy(() => import("./pages/admin/AdminSocios"));
const AdminIndumentaria = lazy(
  () => import("./pages/admin/AdminIndumentaria.jsx"),
);
const AdminFutbol = lazy(() => import("./pages/admin/AdminFutbol.jsx"));
const AdminInfantiles = lazy(() => import("./pages/admin/AdminInfantiles.jsx"));
const AdminTenis = lazy(() => import("./pages/admin/AdminTenis.jsx"));
const AdminPadel = lazy(() => import("./pages/admin/AdminPadel.jsx"));
const AdminPelotaPaleta = lazy(
  () => import("./pages/admin/AdminPelotaPaleta.jsx"),
);
const AdminSalon = lazy(() => import("./pages/admin/AdminSalon.jsx"));
const AdminPiletaHub = lazy(() => import("./pages/admin/AdminPiletaHub.jsx"));
const AdminTurnero = lazy(() => import("./pages/admin/AdminTurnero.jsx"));
const Pileta = lazy(() => import("./pages/public/Pileta.jsx"));
const Carnet = lazy(() => import("./pages/public/Carnet.jsx"));
const AdminConfiguracion = lazy(
  () => import("./pages/admin/AdminConfiguracion.jsx"),
);

function PublicLayout() {
  return (
    <div className="d-flex flex-column min-vh-100">
      <Navbar />
      <main className="flex-grow-1">
        <Outlet />
      </main>
      <Footer />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <ScrollToTop />
        <Suspense
          fallback={
            <div className="text-center p-5 text-muted" role="status">
              Cargando...
            </div>
          }
        >
          <Routes>
            <Route element={<PublicLayout />}>
              <Route path="/" element={<Home />} />
              <Route path="/indumentaria" element={<Indumentaria />} />
              <Route path="/socios" element={<Socios />} />
              <Route path="/pileta" element={<Pileta />} />
              <Route path="/pileta/:section" element={<Pileta />} />
              {/* Direcciones anteriores: redirigen conservando ?mp=retorno */}
              <Route
                path="/colonia"
                element={<RedirectKeepingQuery to="/pileta/colonia" />}
              />
              <Route
                path="/cursos"
                element={<RedirectKeepingQuery to="/pileta/cursos" />}
              />
              <Route path="/carnet/:token" element={<Carnet />} />
              <Route path="/historia" element={<Historia />} />
              <Route path="/deportes" element={<Deportes />} />
              <Route path="/contacto" element={<Contacto />} />
              <Route path="/turnos" element={<Turnos />} />
            </Route>

            <Route path="/admin/login" element={<Login />} />

            <Route element={<ProtectedRoute />}>
              <Route element={<AdminLayout />}>
                <Route
                  element={
                    <ProtectedRoute
                      allowedRoles={["admin", "secretaria", "general"]}
                    />
                  }
                >
                  <Route path="/admin" element={<Dashboard />} />
                  <Route path="/admin/socios" element={<AdminSocios />} />
                  <Route
                    path="/admin/configuracion"
                    element={<AdminConfiguracion />}
                  />
                </Route>

                {/* Pileta: colonia, cursos de natación y pileta libre */}
                <Route
                  element={
                    <ProtectedRoute
                      allowedRoles={["admin", "secretaria", "pileta", "cursos"]}
                    />
                  }
                >
                  <Route path="/admin/pileta" element={<AdminPiletaHub />} />
                  <Route
                    path="/admin/pileta/:section"
                    element={<AdminPiletaHub />}
                  />
                  <Route
                    path="/admin/colonia"
                    element={<Navigate to="/admin/pileta/colonia" replace />}
                  />
                  <Route
                    path="/admin/cursos"
                    element={<Navigate to="/admin/pileta/cursos" replace />}
                  />
                </Route>

                <Route
                  element={
                    <ProtectedRoute
                      allowedRoles={[
                        "admin",
                        "secretaria",
                        "tenis",
                        "padel",
                        "pelota_paleta",
                        "futbol",
                      ]}
                    />
                  }
                >
                  <Route path="/admin/turnero" element={<AdminTurnero />} />
                </Route>

                <Route
                  element={
                    <ProtectedRoute
                      allowedRoles={["admin", "secretaria", "tenis"]}
                    />
                  }
                >
                  <Route path="/admin/tenis" element={<AdminTenis />} />
                </Route>

                <Route
                  element={
                    <ProtectedRoute
                      allowedRoles={["admin", "secretaria", "padel"]}
                    />
                  }
                >
                  <Route path="/admin/padel" element={<AdminPadel />} />
                </Route>

                <Route
                  element={
                    <ProtectedRoute
                      allowedRoles={["admin", "secretaria", "pelota_paleta"]}
                    />
                  }
                >
                  <Route
                    path="/admin/pelota-paleta"
                    element={<AdminPelotaPaleta />}
                  />
                </Route>

                <Route
                  element={
                    <ProtectedRoute
                      allowedRoles={["admin", "secretaria", "salon"]}
                    />
                  }
                >
                  <Route path="/admin/salon" element={<AdminSalon />} />
                </Route>

                <Route
                  element={
                    <ProtectedRoute
                      allowedRoles={["admin", "secretaria", "tienda"]}
                    />
                  }
                >
                  <Route
                    path="/admin/indumentaria"
                    element={<AdminIndumentaria />}
                  />
                </Route>

                <Route
                  element={
                    <ProtectedRoute
                      allowedRoles={["admin", "secretaria", "futbol"]}
                    />
                  }
                >
                  <Route path="/admin/futbol" element={<AdminFutbol />} />
                  <Route
                    path="/admin/cantina"
                    element={<Navigate to="/admin/futbol" replace />}
                  />
                </Route>

                <Route
                  element={
                    <ProtectedRoute
                      allowedRoles={["admin", "secretaria", "juveniles"]}
                    />
                  }
                >
                  <Route
                    path="/admin/infantiles"
                    element={<AdminInfantiles />}
                  />
                </Route>
              </Route>
            </Route>
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
  );
}
