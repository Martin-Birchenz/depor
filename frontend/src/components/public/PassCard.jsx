import { useEffect, useState } from "react";
import QRCode from "qrcode";

const formatDate = (value) =>
  value ? value.split("-").reverse().join("/") : "—";

// Abono de pileta con su QR: se muestra en el celular en la entrada.
export default function PassCard({ pass }) {
  const [qr, setQr] = useState(null);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(pass.code, {
      width: 220,
      margin: 1,
      errorCorrectionLevel: "M",
    })
      .then((url) => active && setQr(url))
      .catch(() => active && setQr(null));
    return () => {
      active = false;
    };
  }, [pass.code]);

  return (
    <div
      className="card border-0 shadow text-center p-4 mx-auto"
      style={{ maxWidth: 360 }}
    >
      <p className="small text-uppercase text-muted fw-bold mb-1">
        Pileta · El Depor
      </p>
      <h4 className="fw-bold mb-1">{pass.name}</h4>
      <p className="mb-3">{pass.holderName}</p>
      {qr ? (
        <img
          src={qr}
          alt={`Código QR del abono ${pass.code}`}
          width="220"
          height="220"
          className="mx-auto"
        />
      ) : (
        <div style={{ height: 220 }} />
      )}
      <p
        className="fs-3 fw-bold font-monospace mt-2 mb-1"
        style={{ letterSpacing: 4 }}
      >
        {pass.code}
      </p>
      <p className="small text-muted mb-0">
        Válido del {formatDate(pass.validFrom)} al {formatDate(pass.validUntil)}
        {pass.entriesTotal
          ? ` · ${pass.entriesTotal} entrada${pass.entriesTotal > 1 ? "s" : ""}`
          : " · ingreso libre"}
      </p>
      <p className="small fw-bold mt-3 mb-0">
        Guardá una captura de pantalla y mostrala en la entrada. También podés
        ingresar con tu DNI.
      </p>
    </div>
  );
}
