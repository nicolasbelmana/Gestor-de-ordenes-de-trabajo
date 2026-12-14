import { z } from "zod";
import { objectIdSchema } from "./common.schema.js";

export const commentSchema = z.object({
  mensaje: z.string().trim().min(1).max(2000)
}).strict();

export const photoUploadSchema = z.object({
  categoria: z.enum(["ANTES", "DESPUES"]),
  descripcion: z.string().trim().max(500).optional()
}).strict();

export const workOrderIdSchema = z.object({ id: objectIdSchema });
export const workOrderPhotoParamsSchema = z.object({
  id: objectIdSchema,
  photoId: objectIdSchema
});
