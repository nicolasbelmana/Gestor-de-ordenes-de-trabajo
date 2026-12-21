import { Types } from "mongoose";
import { WorkOrder } from "../models/WorkOrder.js";
import type { UserRole } from "../models/User.js";
import { ApiError } from "../utils/ApiError.js";
import type { StoredFile, StorageProvider } from "./storage/StorageProvider.js";
import { extractUserId } from "../utils/extractUserId.js";
import path from "node:path";

interface AuthUser {
  id: string;
  rol: UserRole;
  ownerJefeId: string;
}

function canCollaborate(order: {
  creador: Types.ObjectId | string | { _id?: Types.ObjectId | string };
  supervisorResponsable?: Types.ObjectId | string | { _id?: Types.ObjectId | string } | null;
  tecnicosAsignados: Array<Types.ObjectId | string | { _id?: Types.ObjectId | string }>;
}, user: AuthUser): boolean {
  if (user.rol === "JEFE" || user.rol === "SUPERVISOR") return true;
  if (extractUserId(order.creador) === user.id) return true;
  return order.tecnicosAsignados.some((technician) => extractUserId(technician) === user.id);
}

export async function addComment(
  workOrderId: string,
  user: AuthUser,
  message: string
): Promise<{ comentario: { autor: Types.ObjectId; mensaje: string; fecha: Date } }> {
  const order = await WorkOrder.findOne({ _id: workOrderId, ownerJefeId: user.ownerJefeId });
  if (!order) throw new ApiError(404, "Orden de trabajo no encontrada");
  if (!canCollaborate(order, user)) throw new ApiError(403, "Sin acceso a esta orden");

  const comentario = {
    autor: new Types.ObjectId(user.id),
    mensaje: message,
    fecha: new Date()
  };
  order.comentarios.push(comentario);
  await order.save();
  return { comentario };
}

export async function addPhoto(
  workOrderId: string,
  user: AuthUser,
  category: "ANTES" | "DESPUES",
  description: string | undefined,
  file: { buffer: Buffer; mimeType: string; originalName: string },
  storage: StorageProvider
): Promise<StoredFile & { photoId: string }> {
  const order = await WorkOrder.findOne({ _id: workOrderId, ownerJefeId: user.ownerJefeId });
  if (!order) throw new ApiError(404, "Orden de trabajo no encontrada");
  if (!canCollaborate(order, user)) throw new ApiError(403, "Sin acceso a esta orden");

  const stored = await storage.store(file);
  const photo = {
    url: stored.url,
    storageKey: stored.relativePath,
    categoria: category,
    ...(description ? { descripcion: description } : {}),
    subidoPor: new Types.ObjectId(user.id),
    fecha: new Date()
  };
  order.fotos.push(photo);
  await order.save();

  const savedPhoto = order.fotos[order.fotos.length - 1];
  if (!savedPhoto) throw new ApiError(500, "No se pudo registrar la foto");
  return { ...stored, photoId: savedPhoto._id.toString() };
}

export async function getPhoto(
  workOrderId: string,
  photoId: string,
  user: AuthUser,
  storage: StorageProvider
): Promise<{ buffer: Buffer; mimeType: string }> {
  const order = await WorkOrder.findOne({ _id: workOrderId, ownerJefeId: user.ownerJefeId });
  if (!order) throw new ApiError(404, "Orden de trabajo no encontrada");
  if (!canCollaborate(order, user)) throw new ApiError(403, "Sin acceso a esta orden");

  const photo = order.fotos.find((item) => item._id.toString() === photoId);
  if (!photo) throw new ApiError(404, "Foto no encontrada");

  let storageKey = photo.storageKey;
  if (!storageKey) {
    try {
      const pathname = new URL(photo.url, "http://localhost").pathname;
      storageKey = decodeURIComponent(pathname.slice(pathname.lastIndexOf("/") + 1));
    } catch {
      throw new ApiError(404, "Foto no encontrada");
    }
  }
  if (!storageKey || path.basename(storageKey) !== storageKey) {
    throw new ApiError(404, "Foto no encontrada");
  }

  const file = await storage.retrieve(storageKey);
  if (!file) throw new ApiError(404, "Foto no encontrada");
  return file;
}
