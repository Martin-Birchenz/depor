const { z } = require("zod");

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida");
const time = z
  .string()
  .regex(/^(([01]?\d|2[0-3]):[0-5]\d|24:00)$/, "Hora inválida");

const onlineBookingSchema = z.object({
  facilityId: z.coerce.number().int().positive(),
  date,
  start: time,
  dni: z.string().trim().min(6, "DNI inválido").max(20),
  fullName: z.string().trim().min(3, "Ingresá nombre y apellido").max(120),
  phone: z.string().trim().min(6, "Ingresá un teléfono").max(50),
  email: z
    .string()
    .trim()
    .email("Email inválido")
    .max(150)
    .optional()
    .nullable()
    .or(z.literal("")),
});

const adminBookingSchema = z.object({
  facilityId: z.coerce.number().int().positive(),
  date,
  start: time,
  end: time,
  clientName: z.string().trim().min(2).max(120),
  clientPhone: z.string().trim().min(3).max(50),
  dni: z.string().trim().max(20).optional().nullable(),
  price: z.coerce.number().min(0).max(100000000),
  paymentMethod: z
    .enum(["efectivo", "mercadopago", "pendiente"])
    .default("pendiente"),
  reservationType: z
    .enum(["casual", "clase_profesor", "evento"])
    .default("casual"),
  weeks: z.coerce.number().int().min(1).max(26).default(1),
  notes: z.string().trim().max(200).optional().nullable(),
});

const adminStatusSchema = z.object({
  status: z.enum(["confirmada", "cancelada", "completada"]),
  cancelSeries: z.boolean().optional().default(false),
});

const adminPaymentSchema = z.object({
  paymentMethod: z.enum(["efectivo", "mercadopago", "pendiente"]),
});

module.exports = {
  onlineBookingSchema,
  adminBookingSchema,
  adminStatusSchema,
  adminPaymentSchema,
};
