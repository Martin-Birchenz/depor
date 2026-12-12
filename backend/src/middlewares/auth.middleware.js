const jwt = require("jsonwebtoken");

function getSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    // Nunca firmar ni validar tokens con una clave por defecto.
    const error = new Error("JWT_SECRET no configurado en el servidor");
    error.statusCode = 500;
    throw error;
  }
  return secret;
}

const authenticate = (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      const error = new Error("Unauthorized");
      error.statusCode = 401;
      throw error;
    }

    const token = authHeader.split(" ")[1];
    req.user = jwt.verify(token, getSecret());
    next();
  } catch (error) {
    if (
      error.name === "JsonWebTokenError" ||
      error.name === "TokenExpiredError"
    ) {
      error.statusCode = 401;
      error.message = "Unauthorized";
    }
    next(error);
  }
};

// Si llega un token válido se identifica al usuario; si no, se sigue como
// visitante anónimo (sin error).
const optionalAuthenticate = (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return next();
  }
  try {
    req.user = jwt.verify(authHeader.split(" ")[1], getSecret());
  } catch {
    req.user = undefined;
  }
  next();
};

module.exports = authenticate;
module.exports.optionalAuthenticate = optionalAuthenticate;
