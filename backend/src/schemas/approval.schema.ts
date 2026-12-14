import { z } from "zod";

export const rejectApprovalSchema = z.object({
  observacion: z.string().trim().min(3, "La observacion es obligatoria").max(2000)
});

export type RejectApprovalInput = z.infer<typeof rejectApprovalSchema>;
