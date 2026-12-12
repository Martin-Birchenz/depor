import { useEffect, useState } from "react";
import { getCardLink } from "../../service/card.service";

// Número argentino a formato wa.me (549 + característica + número).
function whatsappNumber(phone) {
  let digits = String(phone || "").replace(/\D/g, "");
  if (digits.startsWith("0")) digits = digits.slice(1);
  if (digits.length === 10 && !/^(\d)\1+$/.test(digits)) return `549${digits}`;
  if (digits.startsWith("549") && digits.length === 13) return digits;
  return null;
}

// Enlace al carnet digital del socio, para copiar o mandar por WhatsApp.
export default function MemberCardModal({ member, onClose, addToast }) {
  const id = member.idmembers || member.id;
  const [link, setLink] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getCardLink(id)
      .then(setLink)
      .catch(() => addToast("No se pudo obtener el carnet", "error"));
  }, [id, addToast]);

  const regenerate = async () => {
    setBusy(true);
    try {
      setLink(await getCardLink(id, true));
      addToast(
        "Se generó un enlace nuevo. El anterior ya no funciona.",
        "success",
      );
    } catch {
      addToast("No se pudo regenerar", "error");
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link.url);
      addToast("Enlace copiado", "success");
    } catch {
      addToast(
        "No se pudo copiar: seleccioná el enlace y copialo a mano",
        "error",
      );
    }
  };

  const wa = link ? whatsappNumber(link.phone) : null;
  const message = link
    ? `Hola ${member.first_name}! Este es tu carnet digital de socio del Club Deportivo Nogoyá: ${link.url}`
    : "";

  return (
    <div
      className="modal fade show d-block"
      tabIndex="-1"
      role="dialog"
      aria-modal="true"
      aria-labelledby="card-modal-title"
      style={{ backgroundColor: "rgba(0,0,0,0.6)" }}
    >
      <div className="modal-dialog modal-dialog-centered">
        <div className="modal-content border-0 shadow">
          <div className="modal-header bg-black text-white">
            <h2 className="modal-title h5 fw-bold" id="card-modal-title">
              Carnet digital · {member.first_name} {member.last_name}
            </h2>
            <button
              type="button"
              className="btn-close btn-close-white"
              aria-label="Cerrar"
              onClick={onClose}
            />
          </div>
          <div className="modal-body p-4">
            {!link ? (
              <p className="text-muted small">Generando enlace...</p>
            ) : (
              <>
                <p className="small">
                  Es un enlace privado: quien lo tenga ve el carnet con foto,
                  número y estado de la cuota (sin DNI ni datos de contacto).
                </p>
                <input
                  className="form-control mb-3 font-monospace small"
                  readOnly
                  value={link.url}
                  aria-label="Enlace del carnet"
                  onFocus={(e) => e.target.select()}
                />
                <div className="d-flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="btn btn-dark btn-sm fw-bold"
                    onClick={copy}
                  >
                    Copiar enlace
                  </button>
                  {wa ? (
                    <a
                      className="btn btn-success btn-sm fw-bold"
                      href={`https://wa.me/${wa}?text=${encodeURIComponent(message)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Enviar por WhatsApp
                    </a>
                  ) : (
                    <span className="small text-muted align-self-center">
                      El teléfono cargado no es válido para WhatsApp.
                    </span>
                  )}
                  <a
                    className="btn btn-outline-dark btn-sm"
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Ver carnet
                  </a>
                  <button
                    type="button"
                    className="btn btn-outline-danger btn-sm ms-auto"
                    disabled={busy}
                    onClick={regenerate}
                  >
                    Generar enlace nuevo
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
