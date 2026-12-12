// Carnet digital del socio: un enlace privado por socio que se puede enviar
// por WhatsApp. Muestra foto, número, categoría y si la cuota está al día. El
// QR del carnet apunta al mismo enlace, así en la puerta se ve el estado real.
const crypto = require("node:crypto");
const { Router } = require("express");
const pool = require("../config/db.js");
const authenticate = require("../middlewares/auth.middleware.js");
const { authorize } = require("../middlewares/role.middleware.js");
const { rateLimit } = require("../middlewares/rateLimit.js");
const { sendSuccess } = require("../middlewares/responseHandler.js");
const { isMemberUpToDate } = require("../utils/membership.js");
const { toDateStr } = require("../utils/dates.js");
const { countFamilyMembers } = require("../utils/fees.js");

const router = Router();
const TOKEN_RE = /^[A-Za-z0-9_-]{20,40}$/;

const wrap = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (error) {
    next(error);
  }
};

function cardUrl(token) {
  const base = (process.env.FRONTEND_URL || "http://localhost:5173")
    .split(",")[0]
    .trim()
    .replace(/\/$/, "");
  return `${base}/carnet/${token}`;
}

// Público: ver un carnet por su enlace.
router.get(
  "/:token",
  rateLimit({ windowMs: 10 * 60 * 1000, max: 60, keyPrefix: "card" }),
  wrap(async (req, res) => {
    const { token } = req.params;
    if (!TOKEN_RE.test(token))
      return res.status(404).json({ message: "Carnet no encontrado" });
    const [rows] = await pool.query(
      "SELECT * FROM members WHERE card_token = ? LIMIT 1",
      [token],
    );
    const m = rows[0];
    if (!m || m.status === "inactive") {
      return res
        .status(404)
        .json({ message: "Carnet no encontrado o dado de baja" });
    }
    sendSuccess(res, {
      firstName: m.first_name,
      lastName: m.last_name,
      memberNumber: m.member_number,
      category: m.category,
      photoUrl: m.photo_url || null,
      isUpToDate: isMemberUpToDate(m),
      paidUntil: m.category === "honorario" ? null : toDateStr(m.paid_until),
      familyCount: m.category === "familiar" ? countFamilyMembers(m) : 0,
      memberSince: toDateStr(m.created_at),
      url: cardUrl(token),
    });
  }),
);

// Panel: obtener (o regenerar) el enlace del carnet de un socio.
router.post(
  "/members/:id/link",
  authenticate,
  authorize([]),
  wrap(async (req, res) => {
    const id = Number(req.params.id);
    const [rows] = await pool.query(
      "SELECT card_token, phone FROM members WHERE idmembers = ?",
      [id],
    );
    if (!rows[0])
      return res.status(404).json({ message: "Socio no encontrado" });
    let token = rows[0].card_token;
    if (!token || req.body?.regenerate === true) {
      token = crypto.randomBytes(18).toString("base64url");
      await pool.query(
        "UPDATE members SET card_token = ? WHERE idmembers = ?",
        [token, id],
      );
    }
    sendSuccess(res, { url: cardUrl(token), phone: rows[0].phone });
  }),
);

module.exports = router;
