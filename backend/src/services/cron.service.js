const cron = require("node-cron");
const memberRepository = require("../repositories/member.repository.js");
const emailService = require("./email.service.js");

const CUOTA_MENSUAL = Number(process.env.VALOR_CUOTA_SOCIO) || 5000;

function getMemberFee(member) {
  if (member.category === "honorario") return 0;
  if (member.category === "familiar") {
    let list = [];
    if (typeof member.family_members === "string") {
      try {
        list = JSON.parse(member.family_members);
      } catch {
        list = [];
      }
    } else if (Array.isArray(member.family_members)) {
      list = member.family_members;
    }
    return CUOTA_MENSUAL * (1 + (Array.isArray(list) ? list.length : 0));
  }
  return CUOTA_MENSUAL;
}

const initCronJobs = () => {
  // 1. Verificación diaria de cuotas vencidas según fecha individual paid_until (00:05 AM hora Argentina)
  cron.schedule(
    "* * * * *",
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
