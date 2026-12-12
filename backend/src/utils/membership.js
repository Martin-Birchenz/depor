const pool = require("../config/db.js");
const { todayAR, toDateStr } = require("./dates.js");

// ¿El socio tiene la cuota al día? (honorarios siempre lo están)
function isMemberUpToDate(member, today = todayAR()) {
  if (!member) return false;
  if (member.category === "honorario") return true;
  if (member.status === "debtor" || member.status === "inactive") return false;
  const paidUntil = toDateStr(member.paid_until);
  if (paidUntil) return paidUntil >= today;
  return member.status === "active";
}

function cleanDni(dni) {
  return String(dni || "").replace(/\D/g, "");
}

/**
 * Busca a una persona por DNI como titular o como integrante del grupo
 * familiar de un socio. Devuelve { member, isHolder, upToDate } o null.
 * Los DNI de relleno (todos ceros, unos, etc.) no se consideran.
 */
async function findMembershipByDni(dni) {
  const clean = cleanDni(dni);
  if (clean.length < 6 || /^(\d)\1+$/.test(clean)) return null;

  const [holders] = await pool.query(
    `SELECT * FROM members WHERE REPLACE(dni, '.', '') = ? LIMIT 1`,
    [clean],
  );
  if (holders[0]) {
    return {
      member: holders[0],
      isHolder: true,
      upToDate: isMemberUpToDate(holders[0]),
    };
  }

  const [families] = await pool.query(
    `SELECT * FROM members
     WHERE category = 'familiar'
       AND JSON_SEARCH(family_members, 'one', ?, NULL, '$[*].dni') IS NOT NULL
     LIMIT 1`,
    [clean],
  );
  if (families[0]) {
    return {
      member: families[0],
      isHolder: false,
      upToDate: isMemberUpToDate(families[0]),
    };
  }
  return null;
}

module.exports = { isMemberUpToDate, findMembershipByDni, cleanDni };
