const mysql = require("mysql2/promise");
require("dotenv").config();

// SSL: si se define DB_SSL_CA (el certificado CA que entrega Aiven, en texto
// o en base64) se verifica el certificado del servidor. Sin CA se mantiene el
// comportamiento anterior (cifrado sin verificar) para no cortar el servicio.
function buildSslConfig() {
  if (process.env.DB_SSL !== "true") return undefined;
  const rawCa = process.env.DB_SSL_CA;
  if (!rawCa) return { rejectUnauthorized: false };
  const ca = rawCa.includes("BEGIN CERTIFICATE")
    ? rawCa.replace(/\\n/g, "\n")
    : Buffer.from(rawCa, "base64").toString("utf8");
  return { ca, rejectUnauthorized: true };
}

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  port: Number(process.env.DB_PORT) || 3306,
  waitForConnections: true,
  connectionLimit: Number(process.env.DB_POOL_SIZE) || 10,
  queueLimit: 0,
  ssl: buildSslConfig(),
});

module.exports = pool;
