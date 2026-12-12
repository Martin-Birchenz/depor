// Uso: npm run migrate            -> aplica las migraciones pendientes
//      npm run migrate -- --status -> solo lista las pendientes
require("dotenv").config();
const pool = require("../src/config/db.js");
const {
  runMigrations,
  pendingMigrations,
} = require("../src/config/migrations.js");

(async () => {
  try {
    if (process.argv.includes("--status")) {
      const pending = await pendingMigrations(pool);
      console.log(
        pending.length
          ? `Pendientes: ${pending.map((m) => m.name).join(", ")}`
          : "La base está al día.",
      );
    } else {
      const applied = await runMigrations(pool);
      console.log(
        applied.length
          ? `Listo: ${applied.length} migración(es) aplicada(s).`
          : "No había migraciones pendientes.",
      );
    }
    await pool.end();
  } catch (error) {
    console.error("Error al migrar:", error.message);
    await pool.end();
    process.exit(1);
  }
})();
