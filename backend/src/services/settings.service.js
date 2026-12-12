// Configuración del club editable desde el panel. Se guarda en club_settings
// (una fila JSON por sección) y se mantiene en memoria para lecturas rápidas.
// Los valores por defecto son de EJEMPLO y quedan marcados como
// "precios_confirmados: false": la venta online no se habilita hasta que
// alguien del club los revise y confirme.
const { z } = require("zod");
const pool = require("../config/db.js");

const DEFAULTS = {
  cuota_social: {
    monto: null, // null = usa VALOR_CUOTA_SOCIO del servidor
  },
  pileta: {
    precios_confirmados: false,
    venta_online: true,
    temporada_inicio: "2027-01-02",
    temporada_fin: "2027-03-15",
    horario: "Martes a domingo de 13 a 20 hs",
    abonos: [
      {
        tipo: "diario",
        nombre: "Entrada diaria",
        entradas: 1,
        dias_validez: null,
        precio_socio: 3000,
        precio_no_socio: 5000,
        activo: true,
      },
      {
        tipo: "pack10",
        nombre: "Pack 10 entradas",
        entradas: 10,
        dias_validez: null,
        precio_socio: 25000,
        precio_no_socio: 42000,
        activo: true,
      },
      {
        tipo: "mensual",
        nombre: "Abono mensual",
        entradas: null,
        dias_validez: 30,
        precio_socio: 35000,
        precio_no_socio: 60000,
        activo: true,
      },
      {
        tipo: "temporada",
        nombre: "Abono temporada",
        entradas: null,
        dias_validez: null,
        precio_socio: 80000,
        precio_no_socio: 140000,
        activo: true,
      },
    ],
  },
  colonia: {
    precios_confirmados: false,
    inscripcion_abierta: true,
    pago_online: true,
    fecha_inicio: "2027-01-05",
    fecha_fin: "2027-02-27",
    edad_minima: 4,
    edad_maxima: 13,
    precio_socio: 90000,
    precio_no_socio: 130000,
    turnos: [
      {
        clave: "mañana",
        nombre: "Turno mañana",
        horario: "8:30 a 12:30",
        cupo: 60,
      },
      {
        clave: "tarde",
        nombre: "Turno tarde",
        horario: "14:30 a 18:30",
        cupo: 60,
      },
    ],
  },
  turnos: {
    // Reserva desde la web: apagada hasta que el club la habilite.
    reserva_online: false,
    // Seña para reservas online (0 = se reserva sin pagar por adelantado).
    sena_porcentaje: 0,
    cancelacion_horas: 24,
    anticipacion_dias: 14,
    anticipacion_minima_minutos: 60,
    minutos_para_pagar_sena: 20,
    deportes: {
      futbol_5: {
        online: true,
        duracion: 60,
        apertura: "09:00",
        cierre: "24:00",
      },
      tenis: { online: true, duracion: 60, apertura: "08:00", cierre: "22:00" },
      padel: { online: true, duracion: 90, apertura: "09:00", cierre: "24:00" },
      pelota_paleta: {
        online: true,
        duracion: 60,
        apertura: "09:00",
        cierre: "23:00",
      },
    },
  },
};

const money = z.coerce.number().min(0).max(100000000);
const dateStr = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida (AAAA-MM-DD)");
const timeStr = z
  .string()
  .regex(/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/, "Hora inválida (HH:MM)");

const SCHEMAS = {
  cuota_social: z.object({
    monto: money.nullable(),
  }),
  pileta: z
    .object({
      precios_confirmados: z.boolean(),
      venta_online: z.boolean(),
      temporada_inicio: dateStr,
      temporada_fin: dateStr,
      horario: z.string().trim().max(150),
      abonos: z
        .array(
          z.object({
            tipo: z
              .string()
              .trim()
              .regex(/^[a-z0-9_]{2,30}$/, "Identificador inválido"),
            nombre: z.string().trim().min(2).max(80),
            entradas: z.coerce.number().int().min(1).max(500).nullable(),
            dias_validez: z.coerce.number().int().min(1).max(366).nullable(),
            precio_socio: money,
            precio_no_socio: money,
            activo: z.boolean(),
          }),
        )
        .min(1)
        .max(12),
    })
    .refine((v) => v.temporada_inicio <= v.temporada_fin, {
      message: "La temporada termina antes de empezar",
      path: ["temporada_fin"],
    })
    .refine(
      (v) => new Set(v.abonos.map((a) => a.tipo)).size === v.abonos.length,
      {
        message: "Hay abonos con el mismo identificador",
        path: ["abonos"],
      },
    ),
  colonia: z
    .object({
      precios_confirmados: z.boolean(),
      inscripcion_abierta: z.boolean(),
      pago_online: z.boolean(),
      fecha_inicio: dateStr,
      fecha_fin: dateStr,
      edad_minima: z.coerce.number().int().min(0).max(18),
      edad_maxima: z.coerce.number().int().min(0).max(18),
      precio_socio: money,
      precio_no_socio: money,
      turnos: z
        .array(
          z.object({
            clave: z.enum(["mañana", "tarde"]),
            nombre: z.string().trim().min(2).max(60),
            horario: z.string().trim().max(60),
            cupo: z.coerce.number().int().min(0).max(1000),
          }),
        )
        .min(1)
        .max(2),
    })
    .refine((v) => v.edad_minima <= v.edad_maxima, {
      message: "La edad mínima supera a la máxima",
      path: ["edad_maxima"],
    }),
  turnos: z.object({
    reserva_online: z.boolean(),
    sena_porcentaje: z.coerce.number().int().min(0).max(100),
    cancelacion_horas: z.coerce.number().int().min(0).max(168),
    anticipacion_dias: z.coerce.number().int().min(1).max(90),
    anticipacion_minima_minutos: z.coerce.number().int().min(0).max(2880),
    minutos_para_pagar_sena: z.coerce.number().int().min(5).max(120),
    deportes: z.record(
      z.enum(["futbol_5", "tenis", "padel", "pelota_paleta"]),
      z
        .object({
          online: z.boolean(),
          duracion: z.coerce.number().int().min(30).max(240),
          apertura: timeStr,
          cierre: timeStr,
        })
        .refine((d) => d.apertura < d.cierre, {
          message: "El cierre debe ser posterior a la apertura",
        }),
    ),
  }),
};

let cache = null;
let tableChecked = false;

async function ensureTable() {
  if (tableChecked) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS club_settings (
      setting_key VARCHAR(60) PRIMARY KEY,
      value JSON NOT NULL,
      updated_by INT DEFAULT NULL,
      updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  tableChecked = true;
}

function parseValue(raw) {
  if (raw && typeof raw === "object") return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function load() {
  await ensureTable();
  const [rows] = await pool.query(
    "SELECT setting_key, value FROM club_settings",
  );
  const stored = Object.fromEntries(
    rows.map((r) => [r.setting_key, parseValue(r.value)]),
  );
  const merged = {};
  for (const key of Object.keys(DEFAULTS)) {
    merged[key] = { ...DEFAULTS[key], ...(stored[key] || {}) };
  }
  cache = merged;
  return cache;
}

async function getAll() {
  return cache || load();
}

async function get(section) {
  const all = await getAll();
  return all[section];
}

// Lectura sin esperar (para cálculos síncronos como la cuota). Devuelve el
// último valor cargado o el valor por defecto.
function getCached(section) {
  return (cache || DEFAULTS)[section];
}

async function update(section, value, userId = null) {
  const schema = SCHEMAS[section];
  if (!schema) {
    const error = new Error("Sección de configuración inexistente");
    error.statusCode = 404;
    throw error;
  }
  const parsed = schema.parse(value);
  await ensureTable();
  await pool.query(
    `INSERT INTO club_settings (setting_key, value, updated_by) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE value = VALUES(value), updated_by = VALUES(updated_by)`,
    [section, JSON.stringify(parsed), userId],
  );
  await load();
  return cache[section];
}

// Datos que puede ver cualquiera en la web (sin campos internos).
async function getPublic() {
  const all = await getAll();
  return {
    // Sin credenciales de Mercado Pago la web no ofrece pagos online: todo se
    // cobra en el club.
    pagos_online: Boolean(process.env.MERCADO_PAGO_ACCESS_TOKEN),
    pileta: {
      precios_confirmados: all.pileta.precios_confirmados,
      venta_online: all.pileta.venta_online,
      temporada_inicio: all.pileta.temporada_inicio,
      temporada_fin: all.pileta.temporada_fin,
      horario: all.pileta.horario,
      abonos: all.pileta.abonos.filter((a) => a.activo),
    },
    turnos: {
      reserva_online: all.turnos.reserva_online,
      sena_porcentaje: all.turnos.sena_porcentaje,
      cancelacion_horas: all.turnos.cancelacion_horas,
      anticipacion_dias: all.turnos.anticipacion_dias,
      deportes: all.turnos.deportes,
    },
    colonia: {
      precios_confirmados: all.colonia.precios_confirmados,
      inscripcion_abierta: all.colonia.inscripcion_abierta,
      pago_online: all.colonia.pago_online,
      fecha_inicio: all.colonia.fecha_inicio,
      fecha_fin: all.colonia.fecha_fin,
      edad_minima: all.colonia.edad_minima,
      edad_maxima: all.colonia.edad_maxima,
      precio_socio: all.colonia.precio_socio,
      precio_no_socio: all.colonia.precio_no_socio,
      turnos: all.colonia.turnos,
    },
  };
}

function resetCacheForTests() {
  cache = null;
}

module.exports = {
  DEFAULTS,
  SCHEMAS,
  load,
  get,
  getAll,
  getCached,
  getPublic,
  update,
  resetCacheForTests,
};
