// Ejecutor mínimo de migraciones. Cada archivo de /migrations exporta
// { name, up(db, helpers) } y se aplica una sola vez (registro en
// schema_migrations). Solo se usan migraciones aditivas.
const fs = require("fs");
const path = require("path");

const MIGRATIONS_DIR = path.join(__dirname, "..", "..", "migrations");

function loadMigrations() {
  return fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => /^\d+_.+\.js$/.test(f))
    .sort()
    .map((f) => require(path.join(MIGRATIONS_DIR, f)));
}

function helpersFor(db) {
  return {
    async columnExists(table, column) {
      const [rows] = await db.query(
        `SELECT 1 FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
        [table, column],
      );
      return rows.length > 0;
    },
    async columnLength(table, column) {
      const [rows] = await db.query(
        `SELECT CHARACTER_MAXIMUM_LENGTH AS len FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
        [table, column],
      );
      return rows.length ? Number(rows[0].len) : 0;
    },
    async indexExists(table, index) {
      const [rows] = await db.query(
        `SELECT 1 FROM information_schema.STATISTICS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?`,
        [table, index],
      );
      return rows.length > 0;
    },
  };
}

async function ensureRegistry(db) {
  await db.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name VARCHAR(150) PRIMARY KEY,
      applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
}

async function pendingMigrations(db) {
  await ensureRegistry(db);
  const [rows] = await db.query("SELECT name FROM schema_migrations");
  const applied = new Set(rows.map((r) => r.name));
  return loadMigrations().filter((m) => !applied.has(m.name));
}

async function runMigrations(db, log = console.log) {
  const pending = await pendingMigrations(db);
  const helpers = helpersFor(db);
  for (const migration of pending) {
    log(`[migraciones] Aplicando ${migration.name}...`);
    await migration.up(db, helpers);
    await db.query("INSERT INTO schema_migrations (name) VALUES (?)", [
      migration.name,
    ]);
    log(`[migraciones] ${migration.name} aplicada.`);
  }
  return pending.map((m) => m.name);
}

module.exports = { runMigrations, pendingMigrations };
