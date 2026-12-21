import { z } from "zod";

export const createUserSchema = z.object({
  nombre: z.string().trim().min(1).max(120),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8).max(128),
  rol: z.enum(["JEFE", "SUPERVISOR", "TECNICO"]),
  activo: z.boolean().default(true)
}).strict();

export type CreateUserInput = z.infer<typeof createUserSchema>;
