// Pileta libre: abonos (entrada diaria, packs, mensual, temporada), venta en
// ventanilla u online con Mercado Pago, y control de ingreso por código QR o
// DNI.
const crypto = require("node:crypto");
const pool = require("../config/db.js");
const settings = require("./settings.service.js");
const chargeService = require("./charge.service.js");
const { todayAR, toDateStr } = require("../utils/dates.js");
const { findMembershipByDni, cleanDni } = require("../utils/membership.js");

const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"; // sin 0/O, 1/I/L
const httpError = chargeService.httpError;

function generateCode(length = 8) {
  let code = "";
  for (let i = 0; i < length; i++) {
    code += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  }
  return code;
}

// Argentina es UTC-3 todo el año (sin horario de verano).
function arDayRangeUtc(dateStr) {
  return [`${dateStr} 03:00:00`, `${addDays(dateStr, 1)} 03:00:00`];
}

function addDays(dateStr, days) {
  const d = new Date(`${dateStr}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// Vigencia al activarse: desde hoy (o desde el inicio de temporada si se
// compra antes) hasta el fin de temporada, o por `dias_validez` días.
function computeValidity(passConfig, poolSettings, today = todayAR()) {
  const from =
    today < poolSettings.temporada_inicio
      ? poolSettings.temporada_inicio
      : today;
  let until = poolSettings.temporada_fin;
  if (passConfig.dias_validez) {
    const byDays = addDays(from, passConfig.dias_validez - 1);
    until = byDays < until ? byDays : until;
  }
  return { validFrom: from, validUntil: until };
}

async function getPassConfig(tipo) {
  const poolSettings = await settings.get("pileta");
  const config = poolSettings.abonos.find((a) => a.tipo === tipo && a.activo);
  if (!config)
    throw httpError(400, "Tipo de abono inexistente o deshabilitado");
  return { config, poolSettings };
}

// Precio según si la persona es socia al día (titular o familiar).
async function quote(tipo, dni) {
  const { config, poolSettings } = await getPassConfig(tipo);
  const membership = await findMembershipByDni(dni);
  const isMember = Boolean(membership?.upToDate);
  return {
    tipo: config.tipo,
    nombre: config.nombre,
    entradas: config.entradas,
    isMember,
    memberId: membership?.member?.idmembers ?? null,
    // Socio con cuota vencida: se avisa para que pueda regularizar.
    memberWithDebt: Boolean(membership && !membership.upToDate),
    price: Number(isMember ? config.precio_socio : config.precio_no_socio),
    config,
    poolSettings,
  };
}

async function insertPass(conn, data) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateCode();
    try {
      const [result] = await conn.query(
        `INSERT INTO pool_passes
          (code, pass_type, pass_name, holder_name, holder_dni, holder_phone,
           holder_email, member_id, is_member, entries_total, valid_from,
           valid_until, price, status, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          code,
          data.passType,
          data.passName,
          data.holderName,
          data.holderDni,
          data.holderPhone || null,
          data.holderEmail || null,
          data.memberId,
          data.isMember ? 1 : 0,
          data.entriesTotal,
          data.validFrom || null,
          data.validUntil || null,
          data.price,
          data.status,
          data.createdBy ?? null,
        ],
      );
      return { id: result.insertId, code };
    } catch (error) {
      if (error.code !== "ER_DUP_ENTRY") throw error;
    }
  }
  throw httpError(500, "No se pudo generar un código de abono único");
}

/**
 * Venta de un abono.
 * - staff=true: se cobra en ventanilla (efectivo, transferencia, etc.) y
 *   queda activo en el momento.
 * - staff=false: compra online; queda pendiente hasta que Mercado Pago avise
 *   el pago (o se activa directo si el precio es $0).
 */
async function sellPass(
  input,
  { staff = false, userId = null, paymentMethod = "efectivo" } = {},
) {
  const dni = cleanDni(input.dni);
  if (dni.length < 6) throw httpError(400, "DNI inválido");

  const q = await quote(input.tipo, dni);
  if (!staff) {
    if (!process.env.MERCADO_PAGO_ACCESS_TOKEN && q.price > 0) {
      throw httpError(
        403,
        "La compra online no está disponible por ahora. Comprá tu abono en la pileta.",
      );
    }
    if (!q.poolSettings.venta_online) {
      throw httpError(403, "La venta online de abonos no está habilitada.");
    }
    if (!q.poolSettings.precios_confirmados) {
      throw httpError(
        403,
        "Los precios de la temporada todavía no están confirmados. Consultá en el club.",
      );
    }
    if (todayAR() > q.poolSettings.temporada_fin) {
      throw httpError(400, "La temporada de pileta ya terminó.");
    }
  }

  const paidNow = staff || q.price === 0;
  const { validFrom, validUntil } = computeValidity(q.config, q.poolSettings);

  const conn = await pool.getConnection();
  let passId;
  let code;
  let chargeId;
  try {
    await conn.beginTransaction();
    ({ id: passId, code } = await insertPass(conn, {
      passType: q.config.tipo,
      passName: q.config.nombre,
      holderName: input.fullName.trim(),
      holderDni: dni,
      holderPhone: input.phone,
      holderEmail: input.email,
      memberId: q.memberId,
      isMember: q.isMember,
      entriesTotal: q.config.entradas ?? null,
      validFrom: paidNow ? validFrom : null,
      validUntil: paidNow ? validUntil : null,
      price: q.price,
      status: paidNow ? "activo" : "pendiente_pago",
      createdBy: userId,
    }));

    chargeId = await chargeService.createCharge(conn, {
      kind: "pool_pass",
      referenceId: passId,
      description: `Pileta: ${q.config.nombre}${q.isMember ? " (socio)" : ""}`,
      amount: q.price,
      status: paidNow ? "pagado" : "pendiente",
      paymentSource: paidNow
        ? q.price === 0
          ? "sin_cargo"
          : paymentMethod
        : null,
      payerName: input.fullName.trim(),
      payerDni: dni,
      payerPhone: input.phone,
      payerEmail: input.email,
      createdBy: userId,
    });
    await conn.query("UPDATE pool_passes SET charge_id = ? WHERE id = ?", [
      chargeId,
      passId,
    ]);
    await conn.commit();
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }

  let checkoutUrl = null;
  if (!paidNow) {
    const charge = await chargeService.findById(chargeId);
    checkoutUrl = await chargeService.createCheckout(charge, "/pileta/libre");
  }

  return {
    passId,
    chargeId,
    code: paidNow ? code : null, // el código se entrega recién cuando está pago
    price: q.price,
    isMember: q.isMember,
    status: paidNow ? "activo" : "pendiente_pago",
    validFrom: paidNow ? validFrom : null,
    validUntil: paidNow ? validUntil : null,
    checkoutUrl,
  };
}

// Al pagarse por Mercado Pago: activar el abono y calcular su vigencia.
chargeService.registerPaidHandler("pool_pass", async (conn, charge) => {
  const [rows] = await conn.query(
    "SELECT * FROM pool_passes WHERE id = ? FOR UPDATE",
    [charge.reference_id],
  );
  const pass = rows[0];
  if (!pass || pass.status === "activo") return;
  const poolSettings = await settings.get("pileta");
  const config = poolSettings.abonos.find((a) => a.tipo === pass.pass_type) || {
    dias_validez: null,
  };
  const { validFrom, validUntil } = computeValidity(config, poolSettings);
  await conn.query(
    `UPDATE pool_passes SET status = 'activo', valid_from = ?, valid_until = ?
     WHERE id = ?`,
    [validFrom, validUntil, pass.id],
  );
});

chargeService.registerExpiredHandler("pool_pass", async (charge) => {
  await pool.query(
    "UPDATE pool_passes SET status = 'anulado' WHERE id = ? AND status = 'pendiente_pago'",
    [charge.reference_id],
  );
});

chargeService.registerSummaryHandler("pool_pass", async (charge) => {
  const [rows] = await pool.query(
    "SELECT code, pass_name, holder_name, status, valid_from, valid_until, entries_total FROM pool_passes WHERE id = ?",
    [charge.reference_id],
  );
  const pass = rows[0];
  if (!pass || pass.status !== "activo") return { pass: null };
  return {
    pass: {
      code: pass.code,
      name: pass.pass_name,
      holderName: pass.holder_name,
      validFrom: toDateStr(pass.valid_from),
      validUntil: toDateStr(pass.valid_until),
      entriesTotal: pass.entries_total,
    },
  };
});

function formatPass(p) {
  return {
    ...p,
    valid_from: toDateStr(p.valid_from),
    valid_until: toDateStr(p.valid_until),
    entries_left:
      p.entries_total == null
        ? null
        : Math.max(0, p.entries_total - p.entries_used),
  };
}

/**
 * Control de ingreso. `identifier` es el código del abono (lo escribe un
 * lector de QR o la persona de ventanilla) o un DNI.
 */
async function checkIn(identifier, userId = null) {
  const raw = String(identifier || "")
    .trim()
    .toUpperCase();
  if (!raw) throw httpError(400, "Ingresá el código del abono o el DNI");
  const today = todayAR();

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    let [rows] = await conn.query(
      "SELECT * FROM pool_passes WHERE code = ? FOR UPDATE",
      [raw],
    );

    if (!rows.length) {
      const dni = cleanDni(raw);
      if (dni.length >= 6) {
        [rows] = await conn.query(
          `SELECT * FROM pool_passes
           WHERE holder_dni = ? AND status = 'activo'
             AND valid_from <= ? AND valid_until >= ?
             AND (entries_total IS NULL OR entries_used < entries_total)
           ORDER BY (entries_total IS NULL) DESC, valid_until ASC
           LIMIT 1 FOR UPDATE`,
          [dni, today, today],
        );
        if (!rows.length) {
          await conn.rollback();
          return {
            allowed: false,
            reason:
              "Esa persona no tiene un abono vigente. Puede comprar una entrada en ventanilla.",
          };
        }
      } else {
        await conn.rollback();
        return { allowed: false, reason: "Código de abono inexistente" };
      }
    }

    const pass = rows[0];
    const deny = async (reason) => {
      await conn.rollback();
      return { allowed: false, reason, pass: formatPass(pass) };
    };

    if (pass.status === "pendiente_pago") return deny("El abono no está pago");
    if (pass.status === "anulado") return deny("El abono está anulado");

    const from = toDateStr(pass.valid_from);
    const until = toDateStr(pass.valid_until);
    if (from && today < from)
      return deny(`El abono es válido desde el ${from}`);
    if (until && today > until) return deny(`El abono venció el ${until}`);

    const [already] = await conn.query(
      "SELECT entered_at FROM pool_entries WHERE pass_id = ? AND entry_date = ? ORDER BY id LIMIT 1",
      [pass.id, today],
    );

    // Volver a entrar el mismo día no descuenta otra entrada.
    if (already.length) {
      await conn.query(
        "INSERT INTO pool_entries (pass_id, entry_date, counted, created_by) VALUES (?, ?, 0, ?)",
        [pass.id, today, userId],
      );
      await conn.commit();
      return {
        allowed: true,
        reentry: true,
        message: "Ya había ingresado hoy (no se descuenta otra entrada)",
        pass: formatPass(pass),
      };
    }

    if (pass.entries_total != null && pass.entries_used >= pass.entries_total) {
      return deny("No le quedan entradas en este abono");
    }

    await conn.query(
      "INSERT INTO pool_entries (pass_id, entry_date, counted, created_by) VALUES (?, ?, 1, ?)",
      [pass.id, today, userId],
    );
    await conn.query(
      "UPDATE pool_passes SET entries_used = entries_used + 1 WHERE id = ?",
      [pass.id],
    );
    await conn.commit();

    const updated = formatPass({
      ...pass,
      entries_used: pass.entries_used + 1,
    });
    let photoUrl = null;
    if (pass.member_id) {
      const [m] = await pool.query(
        "SELECT photo_url FROM members WHERE idmembers = ?",
        [pass.member_id],
      );
      photoUrl = m[0]?.photo_url || null;
    }
    return { allowed: true, reentry: false, pass: updated, photoUrl };
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

async function listPasses({ search, status, limit = 200 }) {
  let query = "SELECT * FROM pool_passes WHERE 1=1";
  const params = [];
  if (search) {
    query += " AND (holder_name LIKE ? OR holder_dni LIKE ? OR code = ?)";
    params.push(
      `%${search}%`,
      `%${cleanDni(search) || search}%`,
      search.toUpperCase(),
    );
  }
  if (status) {
    query += " AND status = ?";
    params.push(status);
  }
  query += " ORDER BY created_at DESC, id DESC LIMIT ?";
  params.push(Math.min(Number(limit) || 200, 1000));
  const [rows] = await pool.query(query, params);
  return rows.map(formatPass);
}

async function annulPass(id) {
  const [result] = await pool.query(
    "UPDATE pool_passes SET status = 'anulado' WHERE id = ? AND status != 'anulado'",
    [id],
  );
  if (!result.affectedRows)
    throw httpError(404, "Abono no encontrado o ya anulado");
  await pool.query(
    "UPDATE charges SET status = 'cancelado' WHERE kind = 'pool_pass' AND reference_id = ? AND status = 'pendiente'",
    [id],
  );
}

async function todaySummary(date = todayAR()) {
  const [entries] = await pool.query(
    `SELECT e.id, e.entered_at, e.counted, p.holder_name, p.holder_dni, p.pass_name, p.code, p.is_member
     FROM pool_entries e JOIN pool_passes p ON p.id = e.pass_id
     WHERE e.entry_date = ? ORDER BY e.id DESC`,
    [date],
  );
  // paid_at se guarda en UTC: el día argentino va de 03:00 a 03:00 UTC.
  const [start, end] = arDayRangeUtc(date);
  const [[sales]] = await pool.query(
    `SELECT COUNT(*) AS cantidad, COALESCE(SUM(amount_paid), 0) AS total
     FROM charges WHERE kind = 'pool_pass' AND status = 'pagado'
       AND paid_at >= ? AND paid_at < ?`,
    [start, end],
  );
  const [bySource] = await pool.query(
    `SELECT payment_source, COUNT(*) AS cantidad, COALESCE(SUM(amount_paid), 0) AS total
     FROM charges WHERE kind = 'pool_pass' AND status = 'pagado'
       AND paid_at >= ? AND paid_at < ?
     GROUP BY payment_source`,
    [start, end],
  );
  return {
    date,
    entries,
    people: entries.filter((e) => e.counted).length,
    sales: {
      count: Number(sales.cantidad),
      total: Number(sales.total),
      bySource,
    },
  };
}

module.exports = {
  generateCode,
  computeValidity,
  quote,
  sellPass,
  checkIn,
  listPasses,
  annulPass,
  todaySummary,
  arDayRangeUtc,
};
