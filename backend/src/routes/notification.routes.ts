import { Router } from "express";
import {
  listNotificationsController,
  markAllNotificationsReadController,
  markNotificationReadController
} from "../controllers/notification.controller.js";
import { requireAuth } from "../middlewares/auth.middleware.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const notificationRouter = Router();

notificationRouter.use(requireAuth);
notificationRouter.get("/", asyncHandler(listNotificationsController));
notificationRouter.patch("/read-all", asyncHandler(markAllNotificationsReadController));
notificationRouter.patch("/:id/read", asyncHandler(markNotificationReadController));
