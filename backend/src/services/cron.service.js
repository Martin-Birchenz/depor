const cron = require("node-cron");
const memberRepository = require("../repositories/member.repository.js");
const emailService = require("./email.service.js");

const { monthlyFeeFor: getMemberFee } = require("../utils/fees.js");

const initCronJobs = () => {
  // Día 1 de cada mes a las 6:00: cuotas de cursos y escuelitas del mes.
  cron.schedule(
    "0 6 1 * *",
    async () => {
      try {
        const courseService = require("./course.service.js");
        const result = await courseService.generateMonthlyFees();
        console.log(
          `[CRON] Cuotas de cursos ${result.period}: ${result.created}`,
        );
      } catch (error) {
        if (error.code !== "ER_NO_SUCH_TABLE") {
          console.error(
            "[CRON] Error al generar cuotas de cursos:",
            error.message,
          );
        }
      }
    },
    { timezone: "America/Argentina/Buenos_Aires" },
  );

  // 0. Cada 15 minutos: vencer cobros online no pagados (libera abonos de
  // pileta pendientes).
  cron.schedule("*/15 * * * *", async () => {
    try {
      const chargeService = require("./charge.service.js");
      const n = await chargeService.expirePending();
      if (n) console.log(`[CRON] Cobros online vencidos: ${n}`);
    } catch (error) {
      if (error.code !== "ER_NO_SUCH_TABLE") {
        console.error("[CRON] Error al vencer cobros:", error.message);
      }
    }
  });

  // 1. Verificación diaria de cuotas vencidas según fecha individual paid_until (00:05 AM hora Argentina)
  cron.schedule(
    "5 0 * * *",
    async () => {
      try {
        console.log(
          "[CRON] Ejecutando verificación de vencimientos individuales...",
        );
        const affected = await memberRepository.updateExpiredMemberships({
          includeNullPaidUntil: false,
        });
        console.log(`[CRON] Socios pasados a deudor hoy: ${affected}`);
      } catch (error) {
        console.error("[CRON] Error al actualizar vencimientos:", error);
      }
    },
    {
      timezone: "America/Argentina/Buenos_Aires",
    },
  );

  // 2. Disparo de recordatorios por email (Todos los lunes a las 09:00 AM hora Argentina)
  cron.schedule(
    "0 9 * * 1",
    async () => {
      try {
        console.log("[CRON] Enviando recordatorios semanales a deudores...");
        const debtors = await memberRepository.findAll({ status: "debtor" });
        const recipients = debtors.filter(
          (m) => m.email && m.email.includes("@"),
        );

        for (const debtor of recipients) {
          try {
            await emailService.sendDebtReminder({
              to: debtor.email,
              name: `${debtor.first_name} ${debtor.last_name}`,
              memberNumber: debtor.member_number,
              debtAmount: getMemberFee(debtor),
            });
          } catch (e) {
            console.error(`[CRON] Falló envío a ${debtor.email}:`, e.message);
          }
        }
      } catch (error) {
        console.error("[CRON] Error en recordatorios automáticos:", error);
      }
    },
    {
      timezone: "America/Argentina/Buenos_Aires",
    },
  );
};

module.exports = { initCronJobs };
