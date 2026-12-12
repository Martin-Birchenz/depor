// Límite de pedidos por IP en memoria (sin dependencias). Alcanza para una
// sola instancia en Render; si se escala a varias instancias conviene moverlo
// a Redis.
// Se usa req.ip (respeta "trust proxy" configurado en app.js) y no la cabecera
// X-Forwarded-For directa, que cualquiera puede falsificar para evadir el límite.
function getClientIp(req) {
  return req.ip || req.socket?.remoteAddress || "unknown";
}

function rateLimit({ windowMs, max, message, keyPrefix = "" }) {
  const hits = new Map();

  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits) {
      if (entry.resetAt <= now) hits.delete(key);
    }
  }, windowMs);
  sweep.unref();

  return (req, res, next) => {
    const key = `${keyPrefix}:${getClientIp(req)}`;
    const now = Date.now();
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;

    if (entry.count > max) {
      res.setHeader(
        "Retry-After",
        String(Math.ceil((entry.resetAt - now) / 1000)),
      );
      return res.status(429).json({
        status: "error",
        message:
          message ||
          "Demasiados intentos. Esperá unos minutos y volvé a probar.",
      });
    }
    next();
  };
}

module.exports = { rateLimit, getClientIp };
