import { z } from "zod";
import { inventoryItemSchema, checklistItemSchema } from "./workOrder.schema.js";
import { objectIdSchema } from "./common.schema.js";
import { withWorkOrderSchedule } from "./workOrderSchedule.schema.js";
import { calendarDateQuerySchema } from "./workOrderSchedule.schema.js";

export const updateWorkOrderSchema = withWorkOrderSchedule({
  titulo: z.string().trim().min(1).max(200).optional(),
  equipoSector: z.string().trim().min(1).max(160).optional(),
  prioridad: z.enum(["BAJA", "MEDIA", "ALTA", "URGENTE"]).optional(),
  descripcion: z.string().trim().min(1).max(5000).optional(),
  supervisorResponsable: z.preprocess(
    (value) => typeof value === "string" && value.trim() === "" ? null : value,
    objectIdSchema.nullable().optional()
  ),
  tecnicosAsignados: z.array(objectIdSchema).max(100).optional(),
  checklist: z.array(checklistItemSchema.extend({ _id: objectIdSchema.optional() })).max(500).optional(),
  materialesHerramientas: z.array(inventoryItemSchema).max(500).optional()
}, true);

export const workOrderListSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  estado: z.preprocess(
    (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
    z.enum(["PREPARACION", "PROCESO", "TERMINADA"]).optional()
  ),
  prioridad: z.preprocess(
    (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
    z.enum(["BAJA", "MEDIA", "ALTA", "URGENTE"]).optional()
  ),
  equipoSector: z.preprocess(
    (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
    z.string().trim().min(1).max(160).optional()
  ),
  tecnico: z.preprocess(
    (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
    objectIdSchema.optional()
  ),
  pendientesAprobacion: z.preprocess(
    (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
    z.enum(["true", "false"]).optional()
  ),
  busqueda: z.preprocess(
    (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
    z.string().trim().max(200).optional()
  ),
  fechaDesde: calendarDateQuerySchema.optional(),
  fechaHasta: calendarDateQuerySchema.optional()
}).superRefine((value, context) => {
  if (Boolean(value.fechaDesde) !== Boolean(value.fechaHasta)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: [value.fechaDesde ? "fechaHasta" : "fechaDesde"],
      message: "El rango requiere fechaDesde y fechaHasta"
    });
  }
  if (value.fechaDesde && value.fechaHasta && value.fechaHasta < value.fechaDesde) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["fechaHasta"],
      message: "fechaHasta no puede ser anterior a fechaDesde"
    });
  }
});

export const stateRequestSchema = z.object({
  notaSolicitante: z.string().trim().min(1).max(2000).optional()
}).strict();

export const toggleChecklistSchema = z.object({
  completado: z.boolean()
}).strict();

export const updateMaterialsSchema = z.object({
  materialesHerramientas: z.array(inventoryItemSchema).max(500)
}).strict();

export type UpdateWorkOrderInput = z.infer<typeof updateWorkOrderSchema>;
