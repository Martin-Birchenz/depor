const pool = require("../config/db.js");
const campRegistrationRepository = require("../repositories/campRegistration.js");
const settings = require("./settings.service.js");
const chargeService = require("./charge.service.js");
const { findMembershipByDni, cleanDni } = require("../utils/membership.js");

const httpError = chargeService.httpError;

// Edad (en años cumplidos) a una fecha dada. Acepta "AAAA-MM-DD" o
// "DD/MM/AAAA"; devuelve null si no se puede interpretar.
function ageAt(birthDate, onDate) {
  const str = String(birthDate || "").trim();
  let y;
  let m;
  let d;
  let match = /^(\d{4})-(\d{2})-(\d{2})/.exec(str);
  if (match) [, y, m, d] = match.map(Number);
  else {
    match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(str);
    if (!match) return null;
    [, d, m, y] = match.map(Number);
  }
  const [ty, tm, td] = onDate.split("-").map(Number);
  let age = ty - y;
  if (tm < m || (tm === m && td < d)) age -= 1;
  return age;
}

// Precio de socio solo si el chico o el adulto responsable figuran como socios
// al día (antes alcanzaba con tildar "soy socio").
async function resolveMembership(data) {
  for (const dni of [data.dni, data.guardianDni]) {
    if (!dni) continue;
    const membership = await findMembershipByDni(dni);
    if (membership?.upToDate) return true;
  }
  return false;
}

async function getAvailability() {
  const config = await settings.get("colonia");
  const occupied = await campRegistrationRepository.countOccupied();
  return config.turnos.map((t) => ({
    clave: t.clave,
    nombre: t.nombre,
    horario: t.horario,
    cupo: t.cupo,
    ocupados: occupied[t.clave] || 0,
    disponibles: Math.max(0, t.cupo - (occupied[t.clave] || 0)),
  }));
}

class CampRegistrationService {
  /**
   * Inscripción a la colonia.
   * - Pública: controla inscripción abierta, edad, cupo del turno (si está
   *   completo queda en lista de espera) y, si está habilitado el pago
   *   online, devuelve el link de Mercado Pago. Al pagarse queda confirmada.
   * - Desde el panel: queda confirmada (como antes) y el cobro se registra
   *   aparte con "Registrar pago".
   */
  async register(data, { isStaff = false } = {}) {
    const config = await settings.get("colonia");

    if (!isStaff && !config.inscripcion_abierta) {
      throw httpError(403, "La inscripción a la colonia está cerrada.");
    }

    const age = ageAt(data.minorBirthDate, config.fecha_inicio);
    if (
      !isStaff &&
      age !== null &&
      (age < config.edad_minima || age > config.edad_maxima)
    ) {
      throw httpError(
        400,
        `La colonia es para chicos de ${config.edad_minima} a ${config.edad_maxima} años (al inicio de la colonia).`,
      );
    }

    const shift = config.turnos.find((t) => t.clave === data.shift);
    if (!shift) throw httpError(400, "Turno inexistente");

    const isMember = await resolveMembership(data);
    const priced = config.precios_confirmados || isStaff;
    const amount = priced
      ? Number(isMember ? config.precio_socio : config.precio_no_socio)
      : null;

    const payOnline =
      !isStaff &&
      config.pago_online &&
      config.precios_confirmados &&
      amount > 0 &&
      Boolean(process.env.MERCADO_PAGO_ACCESS_TOKEN) &&
      (await campRegistrationRepository.hasPaymentSupport());

    // Bloqueo para que dos inscripciones simultáneas no superen el cupo.
    const conn = await pool.getConnection();
    let id;
    let status;
    let chargeId = null;
    try {
      const [[lock]] = await conn.query(
        "SELECT GET_LOCK('camp_registration', 10) AS ok",
      );
      if (!lock.ok) throw httpError(503, "Sistema ocupado, probá de nuevo.");
      await conn.beginTransaction();

      const occupied = await campRegistrationRepository.countOccupied(conn);
      const full = (occupied[shift.clave] || 0) >= shift.cupo;
      status = isStaff ? "confirmado" : full ? "lista_espera" : "pendiente";

      id = await campRegistrationRepository.create(
        { ...data, isMember, status, amount },
        conn,
      );

      if (payOnline && status === "pendiente") {
        chargeId = await chargeService.createCharge(conn, {
          kind: "camp",
          referenceId: id,
          description: `Colonia ${shift.nombre}: ${data.minorFullName}${isMember ? " (socio)" : ""}`,
          amount,
          payerName: data.guardianName,
          payerDni: cleanDni(data.guardianDni) || null,
          payerPhone: data.guardianPhone,
          payerEmail: data.guardianEmail || null,
        });
        await campRegistrationRepository.setCharge(id, chargeId, conn);
      }
      await conn.commit();
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      await conn
        .query("SELECT RELEASE_LOCK('camp_registration')")
        .catch(() => {});
      conn.release();
    }

    let checkoutUrl = null;
    if (chargeId) {
      const charge = await chargeService.findById(chargeId);
      try {
        checkoutUrl = await chargeService.createCheckout(
          charge,
          "/pileta/colonia",
        );
      } catch (error) {
        // La vacante queda reservada; se puede pagar en el club.
        console.error("No se pudo crear el pago de colonia:", error.message);
      }
    }

    return {
      id,
      status,
      isMember,
      amount,
      checkoutUrl,
      waitlisted: status === "lista_espera",
    };
  }

  // Cobro en el club (efectivo, transferencia...). Confirma la vacante.
  async registerPayment(id, { paymentMethod, amount }, userId = null) {
    const registration = await campRegistrationRepository.findById(id);
    if (!registration) throw httpError(404, "Inscripción no encontrada");
    if (!(await campRegistrationRepository.hasPaymentSupport())) {
      throw httpError(503, "Falta aplicar la migración 002 (npm run migrate).");
    }

    if (registration.charge_id) {
      const existing = await chargeService.findById(registration.charge_id);
      if (existing?.status === "pagado") {
        throw httpError(409, "Esta inscripción ya está paga.");
      }
      if (existing && existing.status === "pendiente") {
        // Se reutiliza el cobro pendiente (si después llega el pago de MP no
        // se acredita dos veces: ya figura pagado).
        await chargeService.markPaid(existing.id, {
          source: paymentMethod,
          amountPaid: Number(amount),
          userId,
        });
        return campRegistrationRepository.findById(id);
      }
    }

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const chargeId = await chargeService.createCharge(conn, {
        kind: "camp",
        referenceId: id,
        description: `Colonia (${registration.shift}): ${registration.minor_full_name}`,
        amount: Number(amount),
        status: "pagado",
        paymentSource: paymentMethod,
        payerName: registration.guardian_name,
        payerPhone: registration.guardian_phone,
        createdBy: userId,
      });
      await campRegistrationRepository.setCharge(id, chargeId, conn);
      await conn.query(
        `UPDATE camp_registrations SET status = 'confirmado', amount = COALESCE(amount, ?)
         WHERE idcamp_registrations = ? AND status IN ('pendiente', 'lista_espera')`,
        [Number(amount), id],
      );
      await conn.commit();
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      conn.release();
    }
    return campRegistrationRepository.findById(id);
  }

  async getRegistrations(filters) {
    return await campRegistrationRepository.findAll(filters);
  }

  async getAvailability() {
    return getAvailability();
  }

  async updateStatus(id, status) {
    const registration = await campRegistrationRepository.findById(id);

    if (!registration) {
      const error = new Error("Inscripción no encontrada");
      error.statusCode = 404;
      throw error;
    }

    await campRegistrationRepository.updateStatus(id, status);
    return await campRegistrationRepository.findById(id);
  }
}

// Pago online acreditado: la vacante queda confirmada.
chargeService.registerPaidHandler("camp", async (conn, charge) => {
  await conn.query(
    `UPDATE camp_registrations SET status = 'confirmado'
     WHERE idcamp_registrations = ? AND status IN ('pendiente', 'lista_espera')`,
    [charge.reference_id],
  );
});

chargeService.registerSummaryHandler("camp", async (charge) => {
  const registration = await campRegistrationRepository.findById(
    charge.reference_id,
  );
  return registration
    ? {
        camp: {
          minorFullName: registration.minor_full_name,
          shift: registration.shift,
          status: registration.status,
        },
      }
    : {};
});

module.exports = new CampRegistrationService();
module.exports.ageAt = ageAt;
