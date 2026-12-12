const emailService = require("../services/email.service.js");
const memberRepository = require("../repositories/member.repository.js");

const { monthlyFeeFor: getMemberFee } = require("../utils/fees.js");

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class CommunicationController {
  // Disparo manual a deudores (procesamiento en segundo plano para evitar timeout en Render)
  async sendDebtorReminders(req, res, next) {
    try {
      const debtors = await memberRepository.findAll({ status: "debtor" });
      const debtorsWithEmail = debtors.filter(
        (m) => m.email && m.email.includes("@"),
      );

      if (debtorsWithEmail.length === 0) {
        return res.status(200).json({
          message: "No hay socios deudores con correo electrónico registrado.",
          totalDebtors: 0,
        });
      }

      // Respondemos rápido al frontend y enviamos en segundo plano
      res.status(200).json({
        message: `Iniciando envío de recordatorios a ${debtorsWithEmail.length} socio(s) deudor(es).`,
        totalDebtors: debtorsWithEmail.length,
      });

      setImmediate(async () => {
        let sentCount = 0;
        for (const debtor of debtorsWithEmail) {
          try {
            await emailService.sendDebtReminder({
              to: debtor.email.trim(),
              name: `${debtor.first_name} ${debtor.last_name}`,
              memberNumber: debtor.member_number,
              debtAmount: getMemberFee(debtor),
            });
            sentCount++;
            await delay(250);
          } catch (err) {
            console.error(
              `[Mail Deudores] Error enviando a ${debtor.email}:`,
              err.message,
            );
          }
        }
        console.log(
          `[Mail Deudores] Finalizado: ${sentCount}/${debtorsWithEmail.length} enviados.`,
        );
      });
    } catch (error) {
      next(error);
    }
  }

  // Enviar campaña comunitaria/obras a todos los socios (en segundo plano)
  async sendBroadcastCampaign(req, res, next) {
    try {
      const { title, message, projectGoal, linkAction } = req.body;

      if (!title || !message) {
        return res
          .status(400)
          .json({ message: "El título y el mensaje son obligatorios." });
      }

      const allMembers = await memberRepository.findAll({});
      // Evitamos enviar a socios dados de baja
      const recipients = allMembers.filter(
        (m) => m.status !== "inactive" && m.email && m.email.includes("@"),
      );

      if (recipients.length === 0) {
        return res.status(200).json({
          message: "No hay socios activos con correo electrónico registrado.",
          totalRecipients: 0,
        });
      }

      // Deduplicar correos por si un grupo familiar repite email
      const uniqueEmails = [
        ...new Set(recipients.map((m) => m.email.trim().toLowerCase())),
      ];

      res.status(200).json({
        message: `Difusión iniciada: se enviarán ${uniqueEmails.length} correos en segundo plano.`,
        totalRecipients: uniqueEmails.length,
      });

      setImmediate(async () => {
        let sentCount = 0;
        for (const email of uniqueEmails) {
          try {
            await emailService.sendProjectCampaign({
              to: email,
              title,
              message,
              projectGoal,
              linkAction,
            });
            sentCount++;
            await delay(250);
          } catch (err) {
            console.error(
              `[Mail Campaña] Error enviando a ${email}:`,
              err.message,
            );
          }
        }
        console.log(
          `[Mail Campaña] Finalizado: ${sentCount}/${uniqueEmails.length} enviados.`,
        );
      });
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new CommunicationController();
