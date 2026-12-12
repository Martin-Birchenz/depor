// Roles con acceso a todos los módulos. "adminBirchenz" se mantiene por
// compatibilidad con tokens o datos viejos, pero el rol real en la base es "admin".
const SUPER_ROLES = ["admin", "adminBirchenz"];
// Secretaría supervisa todos los módulos operativos del club.
const STAFF_ROLES = [...SUPER_ROLES, "secretaria"];

const authorize = (...allowedRoles) => {
  const roles = Array.isArray(allowedRoles[0]) ? allowedRoles[0] : allowedRoles;

  return (req, res, next) => {
    if (!req.user || !req.user.role) {
      return res
        .status(401)
        .json({ message: "No autenticado o rol no asignado" });
    }

    const userRole = req.user.role;

    if (STAFF_ROLES.includes(userRole) || roles.includes(userRole)) {
      return next();
    }

    return res.status(403).json({
      message: "Acceso denegado: no tenés permisos para gestionar este módulo",
    });
  };
};

// Solo administración general (por ejemplo, crear usuarios del sistema).
const requireSuperAdmin = (req, res, next) => {
  if (req.user && SUPER_ROLES.includes(req.user.role)) return next();
  return res.status(403).json({
    message: "Solo la administración general puede realizar esta acción",
  });
};

module.exports = {
  authorize,
  authorizeRoles: authorize,
  requireSuperAdmin,
  SUPER_ROLES,
  STAFF_ROLES,
};
