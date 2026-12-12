const { Router } = require("express");
const service = require("../services/course.service.js");
const authenticate = require("../middlewares/auth.middleware.js");
const { authorize } = require("../middlewares/role.middleware.js");
const validate = require("../middlewares/validate.middleware.js");
const { rateLimit } = require("../middlewares/rateLimit.js");
const { sendSuccess } = require("../middlewares/responseHandler.js");
const {
  courseSchema,
  enrollSchema,
  enrollmentStatusSchema,
  payFeeSchema,
  attendanceSchema,
} = require("../schemas/course.schema.js");

const router = Router();
const wrap = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (error) {
    next(error);
  }
};
const publicLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 40,
  keyPrefix: "courses-public",
});
const enrollLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: Number(process.env.ENROLL_HOURLY_LIMIT) || 15,
  keyPrefix: "courses-enroll",
});
const period = (v) => (/^\d{4}-(0[1-9]|1[0-2])$/.test(v || "") ? v : undefined);

// --- Público ---
router.get(
  "/public",
  publicLimiter,
  wrap(async (req, res) => {
    const courses = await service.listCourses({ onlyPublic: true });
    sendSuccess(res, courses.map(service.publicCourse));
  }),
);

router.post(
  "/:id/enroll",
  enrollLimiter,
  validate(enrollSchema),
  wrap(async (req, res) => {
    const result = await service.enroll(Number(req.params.id), req.body, {
      publicForm: true,
    });
    sendSuccess(
      res,
      result,
      result.status === "lista_espera"
        ? "El curso está completo: quedaste en lista de espera"
        : "Inscripción registrada",
      201,
    );
  }),
);

router.get(
  "/fees/pending",
  publicLimiter,
  wrap(async (req, res) => {
    sendSuccess(
      res,
      await service.pendingFeesByDni(String(req.query.dni || "")),
    );
  }),
);

router.post(
  "/fees/:id/checkout",
  publicLimiter,
  wrap(async (req, res) => {
    const url = await service.createFeeCheckout(Number(req.params.id), {
      dni: String(req.body?.dni || ""),
    });
    sendSuccess(res, { checkoutUrl: url });
  }),
);

// --- Panel: profesores (rol "cursos"), personal de pileta, secretaría y administración ---
router.use(authenticate, authorize(["cursos", "pileta"]));

router.get(
  "/",
  wrap(async (req, res) => {
    sendSuccess(
      res,
      await service.listCourses({ includeInactive: req.query.all === "true" }),
    );
  }),
);

router.post(
  "/",
  validate(courseSchema),
  wrap(async (req, res) => {
    const id = await service.saveCourse(req.body);
    sendSuccess(res, { id }, "Curso creado", 201);
  }),
);

router.put(
  "/:id",
  validate(courseSchema),
  wrap(async (req, res) => {
    await service.saveCourse(req.body, Number(req.params.id));
    sendSuccess(res, null, "Curso actualizado");
  }),
);

router.get(
  "/summary",
  wrap(async (req, res) => {
    sendSuccess(res, await service.monthSummary(period(req.query.period)));
  }),
);

router.post(
  "/fees/generate",
  wrap(async (req, res) => {
    const result = await service.generateMonthlyFees(period(req.body?.period));
    sendSuccess(res, result, `Cuotas generadas: ${result.created}`);
  }),
);

router.post(
  "/fees/:id/pay",
  validate(payFeeSchema),
  wrap(async (req, res) => {
    await service.payFee(Number(req.params.id), req.body.paymentMethod);
    sendSuccess(res, null, "Cuota cobrada");
  }),
);

router.get(
  "/:id/enrollments",
  wrap(async (req, res) => {
    sendSuccess(
      res,
      await service.listEnrollments(
        Number(req.params.id),
        period(req.query.period),
      ),
    );
  }),
);

router.post(
  "/:id/enrollments",
  validate(enrollSchema),
  wrap(async (req, res) => {
    sendSuccess(
      res,
      await service.enroll(Number(req.params.id), req.body),
      "Inscripción registrada",
      201,
    );
  }),
);

router.patch(
  "/enrollments/:id/status",
  validate(enrollmentStatusSchema),
  wrap(async (req, res) => {
    await service.setEnrollmentStatus(Number(req.params.id), req.body.status);
    sendSuccess(res, null, "Inscripción actualizada");
  }),
);

router.get(
  "/:id/attendance",
  wrap(async (req, res) => {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date || "")
      ? req.query.date
      : null;
    if (!date) return res.status(400).json({ message: "Fecha inválida" });
    sendSuccess(res, await service.getAttendance(Number(req.params.id), date));
  }),
);

router.put(
  "/:id/attendance",
  validate(attendanceSchema),
  wrap(async (req, res) => {
    const saved = await service.saveAttendance(
      Number(req.params.id),
      req.body.date,
      req.body.entries,
      req.user?.userId ?? null,
    );
    sendSuccess(res, { saved }, "Asistencia guardada");
  }),
);

module.exports = router;
