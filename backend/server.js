require("dotenv").config();
const app = require("./src/app.js");
const pool = require("./src/config/db.js");
const {
  runMigrations,
  pendingMigrations,
} = require("./src/config/migrations.js");
const { initCronJobs } = require("./src/services/cron.service.js");
const settings = require("./src/services/settings.service.js");

const PORT = process.env.PORT || 3000;

const REQUIRED_ENV = ["DB_HOST", "DB_USER", "DB_NAME", "JWT_SECRET"];
const RECOMMENDED_ENV = [
  "FRONTEND_URL",
  "BACKEND_URL",
  "MERCADO_PAGO_ACCESS_TOKEN",
  "MERCADO_PAGO_WEBHOOK_SECRET",
];

async function startServer() {
  const missing = REQUIRED_ENV.filter((k) => !process.env[k]);
  if (missing.length) {
    console.error(
      `Faltan variables de entorno obligatorias: ${missing.join(", ")}`,
    );
    process.exit(1);
  }
  const missingRecommended = RECOMMENDED_ENV.filter((k) => !process.env[k]);
  if (missingRecommended.length) {
    console.warn(
      `[config] Variables recomendadas sin definir: ${missingRecommended.join(", ")}`,
    );
  }

  try {
    const connection = await pool.getConnection();
    console.log("Connected to the database");
    connection.release();

    // Las migraciones son aditivas. Por defecto solo se avisa; con
    // RUN_MIGRATIONS_ON_START=true se aplican solas al iniciar.
    if (process.env.RUN_MIGRATIONS_ON_START === "true") {
      await runMigrations(pool);
    } else {
      const pending = await pendingMigrations(pool);
      if (pending.length) {
        console.warn(
          `[migraciones] Hay ${pending.length} migración(es) pendiente(s): ${pending
            .map((m) => m.name)
            .join(", ")}. Ejecutá "npm run migrate".`,
        );
      }
    }

    // Configuración del club (precios, cupos) en memoria.
    await settings.load();

    app.listen(PORT, () => {
      console.log(`Server is running on port ${PORT}`);
    });

    initCronJobs();
  } catch (error) {
    console.error("Error connecting to the database:", error);
    process.exit(1);
  }
}

startServer();
