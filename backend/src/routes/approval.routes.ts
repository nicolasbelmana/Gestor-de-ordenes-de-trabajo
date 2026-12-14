import { Router } from "express";
import { approveController, pendingApprovalsController, rejectController } from "../controllers/workOrder.controller.js";
import { requireAuth } from "../middlewares/auth.middleware.js";
import { requireRoles } from "../middlewares/rbac.middleware.js";
import { validateBody, validateParams } from "../middlewares/validate.middleware.js";
import { rejectApprovalSchema } from "../schemas/approval.schema.js";
import { workOrderIdSchema } from "../schemas/workOrder.schema.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const approvalRouter = Router();

approvalRouter.use(requireAuth);
approvalRouter.use(requireRoles("JEFE"));
approvalRouter.get("/pending", asyncHandler(pendingApprovalsController));
approvalRouter.post("/:id/approve", validateParams(workOrderIdSchema), asyncHandler(approveController));
approvalRouter.post("/:id/reject", validateParams(workOrderIdSchema), validateBody(rejectApprovalSchema), asyncHandler(rejectController));
