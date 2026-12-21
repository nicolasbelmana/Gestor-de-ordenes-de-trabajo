import type { Request, Response } from "express";
import { addComment, addPhoto, getPhoto } from "../services/collaboration.service.js";
import { createStorageProvider } from "../services/storage/storageFactory.js";
import { ApiError } from "../utils/ApiError.js";

function requireRequestUser(request: Request): { id: string; rol: "JEFE" | "SUPERVISOR" | "TECNICO"; ownerJefeId: string } {
  if (!request.user) throw new ApiError(401, "Token requerido");
  return request.user;
}

export async function addCommentController(request: Request, response: Response): Promise<void> {
  const id = (request.params as { id: string }).id;
  const body = request.body as { mensaje: string };
  const result = await addComment(id, requireRequestUser(request), body.mensaje);
  response.status(201).json(result);
}

export async function addPhotoController(request: Request, response: Response): Promise<void> {
  const id = (request.params as { id: string }).id;
  const body = request.body as { categoria: "ANTES" | "DESPUES"; descripcion?: string };
  if (!request.file) throw new ApiError(400, "Se requiere un archivo de imagen");

  const result = await addPhoto(
    id,
    requireRequestUser(request),
    body.categoria,
    body.descripcion,
    {
      buffer: request.file.buffer,
      mimeType: request.file.mimetype,
      originalName: request.file.originalname
    },
    createStorageProvider()
  );
  response.status(201).json(result);
}

export async function getPhotoController(request: Request, response: Response): Promise<void> {
  const { id, photoId } = request.params as { id: string; photoId: string };
  const file = await getPhoto(id, photoId, requireRequestUser(request), createStorageProvider());
  response
    .set("Cache-Control", "private, no-store")
    .set("X-Content-Type-Options", "nosniff")
    .set("Content-Type", file.mimeType)
    .send(file.buffer);
}
