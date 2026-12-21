import { z } from "zod";

export const createUserSchema = z.object({
  nombre: z.string().trim().min(1).max(120),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().trim().min(8).max(128),
  rol: z.enum(["SUPERVISOR", "TECNICO"]),
  activo: z.boolean().default(true)
}).strict();

export const createInitialAdminSchema = createUserSchema.extend({ rol: z.literal("JEFE") });

export type CreateUserInput = z.infer<typeof createUserSchema>;
