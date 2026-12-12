const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const userRepository = require("../repositories/user.repository.js");
const { SUPER_ROLES } = require("../middlewares/role.middleware.js");

class AuthService {
  async login(email, password) {
    const user = await userRepository.findByEmailWithRole(
      String(email).trim().toLowerCase(),
    );

    if (!user) {
      const error = new Error("Invalid email or password");
      error.statusCode = 401;
      throw error;
    }

    const isMatch = await bcrypt.compare(password, user.password);

    // Mismo mensaje para usuario inactivo o clave incorrecta: no revelar qué
    // cuentas existen.
    if (!isMatch || !user.is_active) {
      const error = new Error("Invalid email or password");
      error.statusCode = 401;
      throw error;
    }

    const payload = {
      userId: user.idusers,
      name: user.name,
      email: user.email,
      role: user.role_name,
    };

    const token = jwt.sign(payload, process.env.JWT_SECRET, {
      expiresIn: "8h",
    });

    return {
      token,
      user: {
        id: user.idusers,
        name: user.name,
        email: user.email,
        role: user.role_name,
      },
    };
  }
  async registerUser(userData, requestingUser) {
    const totalUsers = await userRepository.countUsers();

    if (totalUsers > 0) {
      // Antes exigía el rol "adminBirchenz", que no existe en la base: nadie
      // podía crear usuarios nuevos desde el sistema.
      if (!requestingUser || !SUPER_ROLES.includes(requestingUser.role)) {
        const error = new Error(
          "Solo el administrador general puede crear nuevas cuentas",
        );
        error.statusCode = 403;
        throw error;
      }
    }

    userData.email = String(userData.email).trim().toLowerCase();
    const existing = await userRepository.findByEmailWithRole(userData.email);
    if (existing) {
      const error = new Error(`El email ${userData.email} ya está registrado`);
      error.statusCode = 409;
      throw error;
    }

    const salt = await bcrypt.genSalt(12);
    const passwordHash = await bcrypt.hash(userData.password, salt);

    const newId = await userRepository.create({
      roleId: userData.roleId,
      name: userData.name,
      email: userData.email,
      passwordHash,
    });

    return {
      id: newId,
      name: userData.name,
      email: userData.email,
      roleId: userData.roleId,
    };
  }
}

module.exports = new AuthService();
