const { z } = require("zod");

const passBase = {
  tipo: z.string().trim().min(2).max(30),
  dni: z.string().trim().min(6, "DNI inválido").max(20),
  fullName: z.string().trim().min(3, "Ingresá nombre y apellido").max(150),
  phone: z.string().trim().max(50).optional().nullable(),
  email: z
    .string()
    .trim()
    .email("Email inválido")
    .max(150)
    .optional()
    .nullable()
    .or(z.literal("")),
};

// Compra online: el teléfono es obligatorio para poder contactar.
const buyPassSchema = z.object({
  ...passBase,
  phone: z.string().trim().min(6, "Ingresá un teléfono").max(50),
});

const sellPassSchema = z.object({
  ...passBase,
  paymentMethod: z
    .enum(["efectivo", "transferencia", "debito", "credito", "mercadopago_qr"])
    .default("efectivo"),
});

const checkInSchema = z.object({
  identifier: z.string().trim().min(3).max(40),
});

module.exports = { buyPassSchema, sellPassSchema, checkInSchema };
