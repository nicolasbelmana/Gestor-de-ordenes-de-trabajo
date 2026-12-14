import { Router } from "express";
import { loginController, meController } from "../controllers/auth.controller.js";
import { requireAuth } from "../middlewares/auth.middleware.js";
import { validateBody } from "../middlewares/validate.middleware.js";
import { loginSchema } from "../schemas/auth.schema.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const authRouter = Router();

authRouter.post("/login", validateBody(loginSchema), asyncHandler(loginController));
authRouter.get("/me", requireAuth, asyncHandler(meController));
