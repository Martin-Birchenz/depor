import { useEffect, useState } from "react";
import api from "../service/api.js";

// Lee el retorno de Mercado Pago (?mp=retorno&collection_status=...&payment_id=...)
// una sola vez, limpia la URL y, si el pago fue aprobado, lo confirma contra
// el servidor para obtener el detalle (p. ej. el código del abono).
function readReturn() {
  const params = new URLSearchParams(window.location.search);
  if (params.get("mp") !== "retorno") return null;
  const status =
    params.get("collection_status") || params.getAll("status").pop() || "";
  const paymentId = params.get("payment_id") || params.get("collection_id");
  return {
    status,
    paymentId: paymentId && /^\d+$/.test(paymentId) ? paymentId : null,
  };
}

export function useMercadoPagoReturn() {
  const [initial] = useState(readReturn);
  const [state, setState] = useState(() => {
    if (!initial) return null;
    if (initial.status === "approved") return { phase: "confirming" };
    if (initial.status === "pending" || initial.status === "in_process") {
      return { phase: "pending" };
    }
    return { phase: "failed" };
  });

  useEffect(() => {
    if (!initial) return;
    window.history.replaceState({}, document.title, window.location.pathname);
    if (initial.status !== "approved" || !initial.paymentId) return;
    api
      .post("/payments/confirm-return", { paymentId: initial.paymentId })
      .then((res) =>
        setState(
          res.data?.processed
            ? { phase: "approved", charge: res.data.charge }
            : { phase: "pending" },
        ),
      )
      .catch(() => setState({ phase: "unconfirmed" }));
  }, [initial]);

  return [state, setState];
}
