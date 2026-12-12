import { Navigate, useLocation } from "react-router-dom";

// Redirige conservando los parámetros de la URL (por ejemplo, la vuelta de
// Mercado Pago "?mp=retorno&payment_id=...").
export default function RedirectKeepingQuery({ to }) {
  const { search } = useLocation();
  return <Navigate to={`${to}${search}`} replace />;
}
