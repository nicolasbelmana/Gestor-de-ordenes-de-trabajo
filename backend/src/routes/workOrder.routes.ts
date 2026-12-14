import { Router } from "express";
import {
  createWorkOrderController,
  getWorkOrderController,
  listWorkOrdersController,
  requestStateChangeController,
  toggleChecklistController,
  updateMaterialsController,
  updateWorkOrderController,
  authorizeDirectlyController
} from "../controllers/workOrder.controller.js";
import { requireAuth } from "../middlewares/auth.middleware.js";
import { requireRoles } from "../middlewares/rbac.middleware.js";
import { validateBody, validateParams, validateQuery } from "../middlewares/validate.middleware.js";
import { workOrderIdSchema, createWorkOrderSchema } from "../schemas/workOrder.schema.js";
import {
  stateRequestSchema,
  toggleChecklistSchema,
  updateMaterialsSchema,
  updateWorkOrderSchema,
  workOrderListSchema
} from "../schemas/workOrderUpdate.schema.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { workOrderStepParamsSchema } from "../schemas/common.schema.js";

export const workOrderRouter = Router();

workOrderRouter.use(requireAuth);
workOrderRouter.get("/", validateQuery(workOrderListSchema), asyncHandler(listWorkOrdersController));
workOrderRouter.post("/", requireRoles("JEFE", "SUPERVISOR", "TECNICO"), validateBody(createWorkOrderSchema), asyncHandler(createWorkOrderController));
workOrderRouter.get("/:id", validateParams(workOrderIdSchema), asyncHandler(getWorkOrderController));
workOrderRouter.patch("/:id", requireRoles("JEFE", "SUPERVISOR"), validateParams(workOrderIdSchema), validateBody(updateWorkOrderSchema), asyncHandler(updateWorkOrderController));
workOrderRouter.patch("/:id/details", requireRoles("JEFE", "SUPERVISOR"), validateParams(workOrderIdSchema), validateBody(updateWorkOrderSchema), asyncHandler(updateWorkOrderController));
workOrderRouter.post("/:id/state-requests", requireRoles("SUPERVISOR", "TECNICO"), validateParams(workOrderIdSchema), validateBody(stateRequestSchema), asyncHandler(requestStateChangeController));
workOrderRouter.patch("/:id/checklist/:stepId", requireRoles("JEFE", "SUPERVISOR", "TECNICO"), validateParams(workOrderStepParamsSchema), validateBody(toggleChecklistSchema), asyncHandler(toggleChecklistController));
workOrderRouter.patch("/:id/materials", requireRoles("JEFE", "SUPERVISOR", "TECNICO"), validateParams(workOrderIdSchema), validateBody(updateMaterialsSchema), asyncHandler(updateMaterialsController));
workOrderRouter.post("/:id/authorize", requireRoles("JEFE"), validateParams(workOrderIdSchema), asyncHandler(authorizeDirectlyController));
