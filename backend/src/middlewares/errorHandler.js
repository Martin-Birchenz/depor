const { ZodError } = require("zod");
const multer = require("multer");

const errorHandler = (err, req, res, next) => {
  if (res.headersSent) return next(err);

  if (err instanceof ZodError) {
    const issues = err.issues || err.errors || [];
    const formattedErrors = issues.map((issue) => ({
      field: issue.path ? issue.path.join(".") : "general",
      message: issue.message,
    }));

    return res.status(400).json({
      status: "error",
      message: "Error de validación en los datos enviados",
      errors: formattedErrors,
    });
  }

  if (err instanceof multer.MulterError) {
    return res.status(400).json({
      status: "error",
      message:
        err.code === "LIMIT_FILE_SIZE"
          ? "La imagen supera el tamaño máximo de 5 MB"
          : "Archivo inválido",
    });
  }

  // JSON mal formado en el body.
  if (err.type === "entity.parse.failed") {
    return res
      .status(400)
      .json({ status: "error", message: "Formato de datos inválido" });
  }

  // Duplicados de MySQL (DNI, email, etc.) como 409 legible.
  if (err.code === "ER_DUP_ENTRY") {
    return res.status(409).json({
      status: "error",
      message: "Ya existe un registro con esos datos (dato duplicado).",
    });
  }

  const statusCode = err.statusCode || err.status || 500;

  if (statusCode >= 500) {
    console.error(`[${req.method} ${req.originalUrl}]`, err);
  }

  // En errores 500 no se devuelve el mensaje interno (puede exponer SQL,
  // nombres de tablas o datos de configuración).
  const message =
    statusCode >= 500
      ? "Error interno del servidor. Si persiste, avisá a la administración."
      : err.message || "Solicitud inválida";

  return res.status(statusCode).json({ status: "error", message });
};

module.exports = errorHandler;
