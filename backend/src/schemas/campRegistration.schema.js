const { z } = require("zod");

const createCampRegistrationSchema = z.object({
  minorFullName: z
    .string({ required_error: "Name is required" })
    .min(3, { message: "Name must be at least 3 characters long" })
    .max(255)
    .trim(),
  minorBirthDate: z
    .string({ required_error: "Birth date is required" })
    .min(4)
    .max(100)
    .trim(),
  guardianName: z
    .string({ required_error: "Guardian name is required" })
    .min(3, { message: "Guardian name must be at least 3 characters long" })
    .max(255)
    .trim(),
  guardianPhone: z
    .string({ required_error: "Guardian phone is required" })
    .min(6, { message: "Guardian phone must be at least 6 characters long" })
    .max(50)
    .trim(),
  guardianEmail: z
    .string()
    .email()
    .max(150)
    .optional()
    .nullable()
    .or(z.literal("")),
  dni: z.string().trim().max(20).optional().nullable(),
  // DNI del adulto responsable: si es socio al día, corresponde precio de socio.
  guardianDni: z.string().trim().max(20).optional().nullable(),
  shift: z.enum(["mañana", "tarde"]).default("mañana"),
  isMember: z.boolean().optional().default(false),
  medicalNotes: z.string().max(255).optional().nullable(),
});

const updateCampRegistrationStatusSchema = z.object({
  status: z.enum(["pendiente", "confirmado", "baja", "lista_espera"], {
    errorMap: () => ({
      message: "El estado debe ser: pendiente, confirmado, baja o lista_espera",
    }),
  }),
});

const campPaymentSchema = z.object({
  paymentMethod: z
    .enum(["efectivo", "transferencia", "debito", "credito", "mercadopago_qr"])
    .default("efectivo"),
  amount: z.coerce.number().min(0).max(100000000),
});

module.exports = {
  campPaymentSchema,
  createCampRegistrationSchema,
  updateCampRegistrationStatusSchema,
};
