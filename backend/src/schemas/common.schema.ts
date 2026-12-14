import { z } from "zod";

export const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, "ObjectId invalido");
export const workOrderStepParamsSchema = z.object({
  id: objectIdSchema,
  stepId: objectIdSchema
});
export const paginationSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20)
});
