import type { Request, Response } from "express";
import { Notification } from "../models/Notification.js";
import { ApiError } from "../utils/ApiError.js";

function requireRequestUser(request: Request): { id: string } {
  if (!request.user) throw new ApiError(401, "Token requerido");
  return request.user;
}

export async function listNotificationsController(request: Request, response: Response): Promise<void> {
  const user = requireRequestUser(request);
  const unreadOnly = request.query.unreadOnly === "true";
  const filter = unreadOnly
    ? { destinatario: user.id, leida: false }
    : { destinatario: user.id };

  const items = await Notification.find(filter)
    .populate("workOrder", "codigo titulo estado")
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();
  const unreadCount = await Notification.countDocuments({ destinatario: user.id, leida: false });
  response.json({ items, unreadCount });
}

export async function markNotificationReadController(request: Request, response: Response): Promise<void> {
  const user = requireRequestUser(request);
  const id = (request.params as { id: string }).id;
  const notification = await Notification.findOneAndUpdate(
    { _id: id, destinatario: user.id },
    { $set: { leida: true } },
    { new: true }
  ).lean();
  if (!notification) throw new ApiError(404, "Notificacion no encontrada");
  response.json(notification);
}

export async function markAllNotificationsReadController(request: Request, response: Response): Promise<void> {
  const user = requireRequestUser(request);
  await Notification.updateMany(
    { destinatario: user.id, leida: false },
    { $set: { leida: true } }
  );
  response.status(204).end();
}
