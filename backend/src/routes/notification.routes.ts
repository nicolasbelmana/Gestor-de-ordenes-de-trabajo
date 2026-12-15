import { Router } from "express";
import {
  listNotificationsController,
  markAllNotificationsReadController,
  markNotificationReadController
} from "../controllers/notification.controller.js";
import { requireAuth } from "../middlewares/auth.middleware.js";
import { validateParams } from "../middlewares/validate.middleware.js";
import { objectIdSchema } from "../schemas/common.schema.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { z } from "zod";

export const notificationRouter = Router();

notificationRouter.use(requireAuth);
notificationRouter.get("/", asyncHandler(listNotificationsController));
notificationRouter.patch("/read-all", asyncHandler(markAllNotificationsReadController));
notificationRouter.patch("/:id/read", validateParams(z.object({ id: objectIdSchema })), asyncHandler(markNotificationReadController));
