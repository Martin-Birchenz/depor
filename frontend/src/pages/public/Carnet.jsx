import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import QRCode from "qrcode";
import { getCard } from "../../service/card.service";
import { formatDateAR } from "../../utils/dates";

const CATEGORY_LABELS = {
  general: "Socio general",
  familiar: "Grupo familiar",
  cadete: "Cadete",
  honorario: "Socio honorario",
  vitalicio: "Socio vitalicio",
};

// Carnet digital: el socio lo guarda en el celular; el QR lleva a esta misma
// página, así en la puerta se ve el estado de la cuota en el momento.
export default function Carnet() {
  const { token } = useParams();
  const [card, setCard] = useState(null);
  const [qr, setQr] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    getCard(token)
      .then((data) => {
        setCard(data);
        return QRCode.toDataURL(data.url, { width: 180, margin: 1 });
      })
      .then(setQr)
      .catch(() => setError(true));
  }, [token]);

  if (error) {
    return (
      <div className="container py-5 text-center" style={{ maxWidth: 420 }}>
        <h1 className="h4 fw-bold">Carnet no encontrado</h1>
        <p className="text-muted">
          El enlace no es válido o fue reemplazado. Pedí uno nuevo en
          secretaría.
        </p>
      </div>
    );
  }
  if (!card)
    return (
      <div className="container py-5 text-center text-muted">
        Cargando carnet...
      </div>
    );

  return (
    <div className="py-5 bg-light min-vh-100">
      <div className="mx-auto px-3" style={{ maxWidth: 380 }}>
        <div className="card border-0 shadow overflow-hidden">
          <div className="bg-black text-white text-center py-3">
            <div className="fw-bold">CLUB DEPORTIVO NOGOYÁ</div>
            <div className="small text-white-50">Carnet de socio</div>
          </div>
          <div className="p-4 text-center">
            {card.photoUrl ? (
              <img
                src={card.photoUrl}
                alt={`Foto de ${card.firstName}`}
                width="120"
                height="120"
                className="rounded-circle object-fit-cover mb-3 border"
              />
            ) : (
              <div
                className="rounded-circle bg-secondary-subtle mx-auto mb-3 d-flex align-items-center justify-content-center fs-2 fw-bold"
                style={{ width: 120, height: 120 }}
                aria-hidden="true"
              >
                {card.firstName?.[0]}
                {card.lastName?.[0]}
              </div>
            )}
            <h1 className="h4 fw-bold mb-0">
              {card.firstName} {card.lastName}
            </h1>
            <p className="text-muted mb-2">
              {CATEGORY_LABELS[card.category] || card.category}
              {card.memberNumber ? ` · N° ${card.memberNumber}` : ""}
            </p>
            {card.familyCount > 0 && (
              <p className="small mb-2">
                + {card.familyCount} integrante(s) del grupo familiar
              </p>
            )}
            <div
              className={`fw-bold fs-5 rounded py-2 mb-3 ${card.isUpToDate ? "bg-success text-white" : "bg-danger text-white"}`}
              role="status"
            >
              {card.isUpToDate ? "✓ Cuota al día" : "✗ Cuota vencida"}
            </div>
            {card.paidUntil && (
              <p className="small mb-3">
                {card.isUpToDate ? "Cubierta hasta el" : "Venció el"}{" "}
                {formatDateAR(card.paidUntil)}
              </p>
            )}
            {qr && (
              <img
                src={qr}
                alt="Código QR para verificar el carnet"
                width="180"
                height="180"
              />
            )}
            <p className="small text-muted mt-2 mb-0">
              Consultado el{" "}
              {new Date().toLocaleString("es-AR", {
                timeZone: "America/Argentina/Buenos_Aires",
              })}
            </p>
          </div>
        </div>
        {!card.isUpToDate && (
          <Link to="/socios" className="btn btn-dark w-100 mt-3 fw-bold">
            Pagar la cuota online
          </Link>
        )}
        <p className="small text-muted text-center mt-3">
          Guardá esta página en tu celular para tenerla a mano.
        </p>
      </div>
    </div>
  );
}
