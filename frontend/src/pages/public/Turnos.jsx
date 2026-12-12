import { hasWhatsApp, openWhatsApp } from "../../config/club";
import { useEffect, useState } from "react";
import { getFacilities } from "../../service/facility.service";
import LoadingSpinner from "../../components/common/LoadingSpinner";
import OnlineBooking from "../../components/public/OnlineBooking";

// Canchas que se alquilan por hora y tienen precio cargado (el salón y los
// quinchos se cobran por evento y tienen su propio circuito).
const isBookableByHour = (fac) =>
  (fac.pricing_type || "hourly") === "hourly" &&
  Number(fac.default_price || fac.hourly_rate || 0) > 0;

export default function Turnos() {
  const [facilities, setFacilities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    const fetchFacilities = async () => {
      try {
        const data = await getFacilities();
        // Antes, si la API fallaba se mostraban precios escritos a mano que
        // podían no coincidir con los reales. Ahora se avisa del error.
        setFacilities((data || []).filter(isBookableByHour));
      } catch (error) {
        console.error(error);
        setLoadError(true);
      } finally {
        setLoading(false);
      }
    };

    fetchFacilities();
  }, []);

  const handleBookFacility = (facility) => {
    openWhatsApp(
      `¡Hola! Quiero consultar disponibilidad y reservar un turno para: *${facility.name}* en el Club Deportivo Nogoyá.`,
    );
  };

  return (
    <div className="py-5 bg-light min-vh-100">
      <div className="container text-center mb-5">
        <h1 className="section-title mb-2">Alquiler de Canchas y Turnos</h1>
        <p className="lead text-muted mx-auto" style={{ maxWidth: "650px" }}>
          Consultá los aranceles por hora y reservá tu cancha en el predio del
          club. Descuentos exclusivos para socios con cuota al día.
        </p>
      </div>

      <div className="container" style={{ maxWidth: "1000px" }}>
        <OnlineBooking />

        <h2 className="h5 fw-bold mb-3">Tarifas por hora</h2>
        {loading ? (
          <LoadingSpinner message="Cargando reservas..." />
        ) : loadError || facilities.length === 0 ? (
          <div className="alert alert-light border text-center py-4">
            {loadError
              ? "No pudimos cargar las tarifas en este momento. Probá de nuevo más tarde o consultá en secretaría."
              : "Todavía no hay canchas con tarifas publicadas. Consultá en secretaría."}
          </div>
        ) : (
          <div className="row g-4">
            {facilities.map((fac) => {
              const precioGeneral = Number(
                fac.default_price || fac.hourly_rate || 0,
              ); //
              const descuento = Number(fac.member_discount_percent || 0);
              const precioSocio =
                descuento > 0
                  ? Math.round(precioGeneral * (1 - descuento / 100))
                  : Number(fac.member_hourly_rate || precioGeneral);

              return (
                <div key={fac.idfacilities} className="col-12 col-md-6">
                  <div className="card h-100 p-4 border-0 shadow-sm bg-white d-flex flex-column justify-content-between">
                    <div>
                      <div className="d-flex justify-content-between align-items-start mb-2">
                        <h4 className="fw-bold mb-0">{fac.name}</h4>
                      </div>
                      <p className="text-muted small mb-4">{fac.description}</p>
                    </div>

                    <div className="border-top pt-3">
                      <div className="d-flex justify-content-between align-items-baseline mb-1">
                        <span className="text-muted small">
                          Arancel General:
                        </span>
                        <span className="fw-bold fs-5">
                          ${precioGeneral.toLocaleString("es-AR")} / h
                        </span>
                      </div>

                      {descuento > 0 && (
                        <div className="d-flex justify-content-between align-items-baseline mb-3">
                          <span className="badge bg-secondary text-white">
                            Tarifa Socio ({descuento}% OFF)
                          </span>
                          <span className="fw-bold text-success fs-5">
                            ${precioSocio.toLocaleString("es-AR")} / h
                          </span>
                        </div>
                      )}

                      {hasWhatsApp ? (
                        <button
                          type="button"
                          className="btn btn-dark w-100 py-3 fw-bold btn-socio mt-2"
                          onClick={() => handleBookFacility(fac)}
                        >
                          Reservar Turno por WhatsApp
                        </button>
                      ) : (
                        <p className="fw-bold small text-center mt-3 mb-0">
                          Reservas en la secretaría del club.
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="card bg-black text-white p-4 border-0 shadow mt-5 text-center">
          <h4 className="socios-title mb-2">Reglamento de Uso y Turnos</h4>
          <p
            className="text-white-50 small mb-0 mx-auto"
            style={{ maxWidth: "700px" }}
          >
            Los turnos se reservan con antelación. En caso de lluvia o fuerza
            mayor, se reprograman dentro de los 30 días posteriores. El uso de
            calzado adecuado para cada superficie es obligatorio.
          </p>
        </div>
      </div>
    </div>
  );
}
