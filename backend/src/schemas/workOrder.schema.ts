import { z } from "zod";
import { objectIdSchema } from "./common.schema.js";
import { withWorkOrderSchedule } from "./workOrderSchedule.schema.js";

export const prioritySchema = z.enum(["BAJA", "MEDIA", "ALTA", "URGENTE"]);
export const workOrderStateSchema = z.enum(["PREPARACION", "PROCESO", "TERMINADA"]);

export const checklistItemSchema = z.object({
  orden: z.number().int().positive(),
  instruccion: z.string().trim().min(1).max(500),
  completado: z.boolean().default(false)
});

export const inventoryItemSchema = z.object({
  nombre: z.string().trim().min(1).max(120),
  tipo: z.enum(["MATERIAL", "HERRAMIENTA"]),
  cantidad: z.number().nonnegative(),
  unidad: z.string().trim().min(1).max(30),
  condicion: z.enum(["DISPONIBLE_USAR", "FALTANTE_COMPRAR"]),
  estadoCompra: z.enum(["NO_APLICA", "PENDIENTE_COMPRA", "COMPRADO"]),
  costoEstimado: z.number().nonnegative().optional(),
  notas: z.string().trim().max(500).optional()
});

export const createWorkOrderSchema = withWorkOrderSchedule({
  titulo: z.string().trim().min(1).max(200),
  equipoSector: z.string().trim().min(1).max(160),
  prioridad: prioritySchema,
  descripcion: z.string().trim().min(1).max(5000),
  supervisorResponsable: z.preprocess(
    (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
    objectIdSchema.optional()
  ),
  tecnicosAsignados: z.array(objectIdSchema).max(100).default([]),
  checklist: z.array(checklistItemSchema).max(500).default([]),
  materialesHerramientas: z.array(inventoryItemSchema).max(500).default([])
});

export const workOrderIdSchema = z.object({ id: objectIdSchema });

export type CreateWorkOrderInput = z.infer<typeof createWorkOrderSchema>;
