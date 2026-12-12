import { useEffect, useState } from "react";
import { hasWhatsApp, whatsappLink } from "../../../config/club";
import { quotePass, buyPass } from "../../../service/pool.service";

const money = (n) => `$${Number(n || 0).toLocaleString("es-AR")}`;

const errorText = (error, fallback) =>
  error.response?.data?.errors?.map((e) => e.message).join(", ") ||
  error.response?.data?.message ||
  fallback;

function BuyPassModal({ abono, onClose }) {
  const [form, setForm] = useState({
    dni: "",
    fullName: "",
    phone: "",
    email: "",
  });
  const [quote, setQuote] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  // Precio según DNI (socio al día o no), con una pequeña espera al tipear.
  useEffect(() => {
    const dni = form.dni.replace(/\D/g, "");
    if (dni.length < 7) return undefined;
    const t = setTimeout(() => {
      quotePass(abono.tipo, dni)
        .then(setQuote)
        .catch(() => setQuote(null));
    }, 400);
    return () => clearTimeout(t);
  }, [form.dni, abono.tipo]);

  const visibleQuote = form.dni.replace(/\D/g, "").length >= 7 ? quote : null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const result = await buyPass({ tipo: abono.tipo, ...form });
      if (result.checkoutUrl) {
        window.location.assign(result.checkoutUrl);
        return;
      }
      setError(
        "No se pudo iniciar el pago. Probá de nuevo o comprá en la pileta.",
      );
    } catch (err) {
      setError(errorText(err, "No se pudo iniciar la compra."));
    }
    setLoading(false);
  };

  return (
    <div
      className="modal fade show d-block"
      tabIndex="-1"
      role="dialog"
      aria-modal="true"
      aria-labelledby="buy-pass-title"
      style={{ backgroundColor: "rgba(0,0,0,0.6)" }}
    >
      <div className="modal-dialog modal-dialog-centered">
        <form className="modal-content border-0 shadow" onSubmit={handleSubmit}>
          <div className="modal-header bg-black text-white">
            <h5 className="modal-title fw-bold" id="buy-pass-title">
              {abono.nombre}
            </h5>
            <button
              type="button"
              className="btn-close btn-close-white"
              aria-label="Cerrar"
              onClick={onClose}
            />
          </div>
          <div className="modal-body p-4">
            <label className="form-label small fw-bold" htmlFor="buy-dni">
              DNI de quien va a usar el abono *
            </label>
            <input
              id="buy-dni"
              className="form-control mb-2"
              inputMode="numeric"
              required
              value={form.dni}
              onChange={(e) => setForm({ ...form, dni: e.target.value })}
            />
            {visibleQuote && (
              <div
                className={`small mb-3 ${visibleQuote.isMember ? "text-success" : "text-muted"}`}
              >
                {visibleQuote.isMember
                  ? `Socio/a al día: precio de socio ${money(visibleQuote.price)}`
                  : visibleQuote.memberWithDebt
                    ? `Figurás como socio/a pero con la cuota vencida: ${money(visibleQuote.price)}. Si te ponés al día pagás precio de socio.`
                    : `Precio: ${money(visibleQuote.price)}`}
              </div>
            )}
            <label className="form-label small fw-bold" htmlFor="buy-name">
              Nombre y apellido *
            </label>
            <input
              id="buy-name"
              className="form-control mb-3"
              required
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
            />
            <div className="row g-2">
              <div className="col-6">
                <label className="form-label small fw-bold" htmlFor="buy-phone">
                  Teléfono *
                </label>
                <input
                  id="buy-phone"
                  type="tel"
                  className="form-control"
                  required
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                />
              </div>
              <div className="col-6">
                <label className="form-label small fw-bold" htmlFor="buy-email">
                  Email
                </label>
                <input
                  id="buy-email"
                  type="email"
                  className="form-control"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </div>
            </div>
            {error && (
              <div className="alert alert-danger small mt-3 mb-0">{error}</div>
            )}
          </div>
          <div className="modal-footer">
            <button
              type="submit"
              className="btn btn-dark fw-bold w-100 py-2"
              disabled={loading}
            >
              {loading
                ? "Redirigiendo a Mercado Pago..."
                : `Pagar ${visibleQuote ? money(visibleQuote.price) : ""} con Mercado Pago`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function PiletaLibreSection({ config }) {
  const [buying, setBuying] = useState(null);
  const pileta = config?.pileta;

  return (
    <>
      <div className="mt-2">
        {pileta && !pileta.precios_confirmados && (
          <div className="alert alert-warning text-center">
            Los precios de la temporada se publican en breve. Consultá en el
            club.
          </div>
        )}

        {pileta?.precios_confirmados && (
          <div className="row g-3">
            {pileta.abonos.map((a) => (
              <div className="col-12 col-sm-6 col-lg-3" key={a.tipo}>
                <div className="card h-100 border-0 shadow-sm p-3">
                  <h3 className="h6 fw-bold mb-1">{a.nombre}</h3>
                  <p className="small text-muted mb-3">
                    {a.entradas
                      ? `${a.entradas} entrada${a.entradas > 1 ? "s" : ""}`
                      : "Ingreso libre"}
                    {a.dias_validez
                      ? ` · ${a.dias_validez} días`
                      : " · toda la temporada"}
                  </p>
                  <div className="d-flex justify-content-between small">
                    <span>Socio</span>
                    <strong className="text-success">
                      {money(a.precio_socio)}
                    </strong>
                  </div>
                  <div className="d-flex justify-content-between small mb-3">
                    <span>No socio</span>
                    <strong>{money(a.precio_no_socio)}</strong>
                  </div>
                  {pileta.venta_online && config.pagos_online ? (
                    <button
                      type="button"
                      className="btn btn-dark btn-sm fw-bold mt-auto"
                      onClick={() => setBuying(a)}
                    >
                      Comprar online
                    </button>
                  ) : (
                    <p className="small fw-bold mt-auto mb-0">
                      Venta en la pileta
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="card border-0 shadow-sm p-4 mt-4">
          <h3 className="h6 fw-bold">¿Cómo funciona?</h3>
          <ol className="small mb-0">
            <li>
              Elegí tu abono e ingresá tu DNI: si sos socio/a al día (o
              integrante de un grupo familiar al día) se aplica el precio de
              socio solo.
            </li>
            <li>
              {config?.pagos_online
                ? "Pagás con Mercado Pago y recibís tu abono con un código QR."
                : "Lo pagás en la pileta y recibís tu abono con un código QR."}
            </li>
            <li>En la entrada mostrás el QR o decís tu DNI.</li>
          </ol>
          {hasWhatsApp && (
            <a
              className="btn btn-outline-dark btn-sm mt-3 align-self-start"
              href={whatsappLink(
                "Hola! Quería consultar por la pileta libre en el club",
              )}
              target="_blank"
              rel="noopener noreferrer"
            >
              Consultas por WhatsApp
            </a>
          )}
        </div>
      </div>
      {buying && (
        <BuyPassModal abono={buying} onClose={() => setBuying(null)} />
      )}
    </>
  );
}
