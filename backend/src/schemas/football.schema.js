const { z } = require("zod");

const optionalDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida")
  .optional()
  .nullable()
  .or(z.literal("").transform(() => null));
const optionalText = (max) => z.string().trim().max(max).optional().nullable();

const TRANSFER_TYPES = [
  "fichaje",
  "prestamo_entrante",
  "prestamo_saliente",
  "baja",
];
const TRANSFER_STATUS = ["en_tramite", "aprobado", "rechazado", "finalizado"];

const playerSchema = z.object({
  firstName: z.string().trim().min(1, "Ingresá el nombre").max(100),
  lastName: z.string().trim().min(1, "Ingresá el apellido").max(100),
  dni: z.string().trim().min(6, "DNI inválido").max(20),
  birthDate: optionalDate,
  phone: optionalText(50),
  division: z.enum(["primera", "sub23"]).default("primera"),
  insuranceStatus: z
    .enum(["pendiente_alta", "activo", "baja_solicitada", "inactivo"])
    .default("pendiente_alta"),
  insuranceValidUntil: optionalDate,
  notes: optionalText(255),
  // Solo al dar de alta: pase con el que se incorpora al plantel.
  initialPass: z
    .object({
      type: z.enum(["fichaje", "prestamo_entrante", "ninguno"]),
      otherClub: optionalText(120),
      startDate: optionalDate,
      endDate: optionalDate,
      status: z.enum(["en_tramite", "aprobado"]).default("aprobado"),
    })
    .optional(),
});

const insuranceSchema = z.object({
  insuranceStatus: z.enum([
    "pendiente_alta",
    "activo",
    "baja_solicitada",
    "inactivo",
  ]),
  insuranceValidUntil: optionalDate,
});

const transferSchema = z.object({
  playerId: z.coerce.number().int().positive(),
  type: z.enum(TRANSFER_TYPES),
  otherClub: optionalText(120),
  startDate: optionalDate,
  endDate: optionalDate,
  status: z.enum(TRANSFER_STATUS).default("en_tramite"),
  notes: optionalText(255),
});

const transferUpdateSchema = z.object({
  status: z.enum(TRANSFER_STATUS).optional(),
  otherClub: optionalText(120),
  startDate: optionalDate,
  endDate: optionalDate,
  notes: optionalText(255),
});

const tournamentSchema = z.object({
  name: z.string().trim().min(2, "Ingresá el nombre del torneo").max(120),
  season: optionalText(20),
  maxPlayers: z.coerce.number().int().min(1).max(60).default(30),
  notes: optionalText(255),
  division: z.enum(["todas", "primera", "sub23"]).default("todas"),
  startDate: optionalDate,
  endDate: optionalDate,
});

const jersey = z.coerce
  .number()
  .int()
  .min(1)
  .max(99)
  .optional()
  .nullable()
  .or(z.literal("").transform(() => null));

const tournamentPlayerSchema = z.object({
  playerId: z.coerce.number().int().positive(),
  jerseyNumber: jersey,
});

const jerseySchema = z.object({ jerseyNumber: jersey });

module.exports = {
  playerSchema,
  insuranceSchema,
  transferSchema,
  transferUpdateSchema,
  tournamentSchema,
  tournamentPlayerSchema,
  jerseySchema,
};
