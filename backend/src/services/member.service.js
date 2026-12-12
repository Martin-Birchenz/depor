const memberRepository = require("../repositories/member.repository.js");
const { addMonths, todayAR, toDateStr } = require("../utils/dates.js");

class MemberService {
  async registerMember(input, { isStaff = false } = {}) {
    const data = { ...input };

    if (!isStaff) {
      // Solicitud pública de asociación: queda como "deudor" sin vencimiento
      // hasta que pague (online o en secretaría). Antes se podía enviar
      // status "active", categoría "honorario", vencimiento 2099 o elegir el
      // N° de socio, y además se regalaba un mes de cuota.
      if (!["general", "cadete", "familiar"].includes(data.category)) {
        data.category = "general";
      }
      data.status = "debtor";
      data.paidUntil = null;
      delete data.memberNumber;
      delete data.createdAt;
      delete data.prepaidPlan;
    }

    const existingDni = await memberRepository.findByDni(data.dni);

    if (existingDni) {
      const error = new Error("DNI already exists");
      error.statusCode = 409;
      throw error;
    }

    if (data.memberNumber) {
      const existingNumber = await memberRepository.findByMemberNumber(
        data.memberNumber,
      );

      if (existingNumber) {
        const error = new Error("Member number already exists");
        error.statusCode = 409;
        throw error;
      }
    }

    // Alta desde el panel sin vencimiento explícito: se mantiene el criterio
    // anterior (1 mes desde el ingreso) para no cambiar el flujo de secretaría.
    if (isStaff && !data.paidUntil && data.status !== "debtor") {
      const base = toDateStr(data.createdAt) || todayAR();
      data.paidUntil = addMonths(base, 1);
    }

    const created = await memberRepository.create(data);

    return {
      ...data,
      // Formato anterior ({ insertId, memberNumber }) conservado por
      // compatibilidad con el frontend.
      id: created,
      idmembers: created.insertId,
      memberNumber: created.memberNumber,
    };
  }

  async getMembers(filters) {
    return await memberRepository.findAll(filters);
  }

  async getMemberByDni(dni) {
    const member = await memberRepository.findByDni(dni);

    if (!member) {
      const error = new Error("Member not found");
      error.statusCode = 404;
      throw error;
    }

    return member;
  }

  async updateMemberStatus(id, status) {
    const member = await memberRepository.findById(id);
    if (!member) {
      const error = new Error("Member not found");
      error.statusCode = 404;
      throw error;
    }
    await memberRepository.updateStatus(id, status);
    return await memberRepository.findById(id);
  }

  async updateMember(id, data) {
    const member = await memberRepository.findById(id);
    if (!member) {
      const error = new Error("Socio no encontrado");
      error.statusCode = 404;
      throw error;
    }

    if (data.dni && data.dni !== member.dni) {
      const existing = await memberRepository.findByDni(data.dni);
      if (existing && (existing.idmembers || existing.id) !== Number(id)) {
        const error = new Error("El DNI ya pertenece a otro socio");
        error.statusCode = 409;
        throw error;
      }
    }

    if (
      data.memberNumber &&
      Number(data.memberNumber) !== Number(member.member_number)
    ) {
      const existingNum = await memberRepository.findByMemberNumber(
        Number(data.memberNumber),
      );
      if (
        existingNum &&
        (existingNum.idmembers || existingNum.id) !== Number(id)
      ) {
        const error = new Error("El número de socio ya está asignado");
        error.statusCode = 409;
        throw error;
      }
    }

    await memberRepository.update(id, data);
    return await memberRepository.findById(id);
  }

  async deleteMember(id) {
    const member = await memberRepository.findById(id);
    if (!member) {
      const error = new Error("Socio no encontrado");
      error.statusCode = 404;
      throw error;
    }
    await memberRepository.deleteById(id);
    return true;
  }
}

module.exports = new MemberService();
