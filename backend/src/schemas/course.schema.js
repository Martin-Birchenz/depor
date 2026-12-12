const { z } = require("zod");

const money = z.coerce.number().min(0).max(100000000);
const optionalText = (max) => z.string().trim().max(max).optional().nullable();

const courseSchema = z.object({
  name: z.string().trim().min(2).max(120),
  discipline: z.string().trim().min(2).max(60),
  coach_name: optionalText(120),
  description: optionalText(500),
  schedule: optionalText(150),
  age_range: optionalText(60),
  capacity: z.coerce.number().int().min(1).max(1000),
  monthly_fee: money,
  member_monthly_fee: money,
  is_public: z.boolean().default(true),
  is_active: z.boolean().default(true),
});

const enrollSchema = z.object({
  studentName: z.string().trim().min(3, "Ingresá nombre y apellido").max(150),
  dni: z.string().trim().min(6, "DNI inválido").max(20),
  birthDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida")
    .optional()
    .nullable()
    .or(z.literal("")),
  guardianName: optionalText(150),
  guardianDni: optionalText(20),
  phone: z.string().trim().min(6, "Ingresá un teléfono").max(50),
  email: z
    .string()
    .trim()
    .email("Email inválido")
    .max(150)
    .optional()
    .nullable()
    .or(z.literal("")),
  medicalNotes: optionalText(255),
});

const enrollmentStatusSchema = z.object({
  status: z.enum(["activo", "lista_espera", "baja"]),
});

const payFeeSchema = z.object({
  paymentMethod: z.enum([
    "efectivo",
    "transferencia",
    "debito",
    "credito",
    "mercadopago_qr",
  ]),
});

const attendanceSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  entries: z
    .array(
      z.object({
        enrollmentId: z.coerce.number().int().positive(),
        present: z.boolean(),
      }),
    )
    .max(500),
});

module.exports = {
  courseSchema,
  enrollSchema,
  enrollmentStatusSchema,
  payFeeSchema,
  attendanceSchema,
};
