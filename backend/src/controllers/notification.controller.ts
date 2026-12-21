import type { Request, Response } from "express";
import { Notification } from "../models/Notification.js";
import { ApiError } from "../utils/ApiError.js";

function requireRequestUser(request: Request): { id: string; ownerJefeId: string } {
  if (!request.user) throw new ApiError(401, "Token requerido");
  return request.user;
}

export async function listNotificationsController(request: Request, response: Response): Promise<void> {
  const user = requireRequestUser(request);
  const filter = { destinatario: user.id, ownerJefeId: user.ownerJefeId };
  const items = await Notification.find(filter)
    .sort({ createdAt: -1 })
    .limit(30)
    .lean();
  const unreadCount = await Notification.countDocuments({ ...filter, leida: false });
  response.json({
    items: items.map((item) => ({
      _id: item._id.toString(),
      usuarioDestino: item.destinatario.toString(),
      tipo: item.tipo,
      titulo: item.titulo,
      mensaje: item.mensaje,
      leida: item.leida,
      ...(item.workOrder ? { workOrderId: item.workOrder.toString() } : {}),
      createdAt: item.createdAt.toISOString()
    })),
    unreadCount
  });
}

export async function markNotificationReadController(request: Request, response: Response): Promise<void> {
  const user = requireRequestUser(request);
  const id = (request.params as { id: string }).id;
  const notification = await Notification.findOneAndUpdate(
    { _id: id, destinatario: user.id, ownerJefeId: user.ownerJefeId },
    { $set: { leida: true } },
    { new: true }
  ).lean();
  if (!notification) throw new ApiError(404, "Notificacion no encontrada");
  response.json({
    _id: notification._id.toString(),
    usuarioDestino: notification.destinatario.toString(),
    tipo: notification.tipo,
    titulo: notification.titulo,
    mensaje: notification.mensaje,
    leida: notification.leida,
    ...(notification.workOrder ? { workOrderId: notification.workOrder.toString() } : {}),
    createdAt: notification.createdAt.toISOString()
  });
}

export async function markAllNotificationsReadController(request: Request, response: Response): Promise<void> {
  const user = requireRequestUser(request);
  await Notification.updateMany(
    { destinatario: user.id, ownerJefeId: user.ownerJefeId, leida: false },
    { $set: { leida: true } }
  );
  response.status(204).end();
}
