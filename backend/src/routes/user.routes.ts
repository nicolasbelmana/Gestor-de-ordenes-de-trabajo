import { Router } from "express";
import { createUserController, listUsersController } from "../controllers/user.controller.js";
import { requireAuth } from "../middlewares/auth.middleware.js";
import { requireRoles } from "../middlewares/rbac.middleware.js";
import { validateBody } from "../middlewares/validate.middleware.js";
import { createUserSchema } from "../schemas/user.schema.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const userRouter = Router();

userRouter.use(requireAuth);
userRouter.get("/", requireRoles("JEFE", "SUPERVISOR"), asyncHandler(listUsersController));
userRouter.use(requireRoles("JEFE"));
userRouter.post("/", validateBody(createUserSchema), asyncHandler(createUserController));
