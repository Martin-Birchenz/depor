import PassCard from "../PassCard";

// Mensaje al volver de Mercado Pago (abono de pileta, colonia o cuota de curso).
export default function MercadoPagoReturnBanner({ state, onClose }) {
  if (!state) return null;
  if (state.phase === "confirming") {
    return (
      <div className="alert alert-info">
        Confirmando tu pago con Mercado Pago...
      </div>
    );
  }
  if (state.phase === "approved" && state.charge?.pass) {
    return (
      <div className="mb-4">
        <div className="alert alert-success text-center">
          ¡Pago acreditado! Este es tu abono de pileta.
        </div>
        <PassCard pass={state.charge.pass} />
        <div className="text-center mt-3">
          <button type="button" className="btn btn-link" onClick={onClose}>
            Cerrar
          </button>
        </div>
      </div>
    );
  }
  if (state.phase === "approved") {
    const { camp, courseFee } = state.charge || {};
    return (
      <div className="alert alert-success">
        ¡Pago acreditado!{" "}
        {camp
          ? `La vacante de ${camp.minorFullName} en la colonia quedó confirmada.`
          : courseFee
            ? `Cuota de ${courseFee.course} (${courseFee.period}) pagada. ¡Gracias!`
            : ""}
      </div>
    );
  }
  if (state.phase === "pending") {
    return (
      <div className="alert alert-warning">
        Tu pago quedó pendiente en Mercado Pago. Apenas se apruebe se acredita
        solo.
      </div>
    );
  }
  if (state.phase === "unconfirmed") {
    return (
      <div className="alert alert-warning">
        El pago se hizo, pero todavía no pudimos confirmarlo. Se acreditará
        solo; si no, acercate al club con el número de operación.
      </div>
    );
  }
  return (
    <div className="alert alert-danger">
      El pago no se completó o fue rechazado. Podés intentarlo de nuevo.
    </div>
  );
}
