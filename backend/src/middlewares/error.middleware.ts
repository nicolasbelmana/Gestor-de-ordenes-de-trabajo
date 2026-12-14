import type { NextFunction, Request, Response } from "express";
import multer from "multer";
import { ApiError } from "../utils/ApiError.js";

export function errorMiddleware(
  error: unknown,
  _request: Request,
  response: Response,
  _next: NextFunction
): void {
  if (error instanceof ApiError) {
    response.status(error.statusCode).json({ message: error.message });
    return;
  }

  if (error instanceof multer.MulterError) {
    if (error.code === "LIMIT_FILE_SIZE") {
      response.status(413).json({ message: "La imagen supera el tamaño máximo permitido" });
      return;
    }
    response.status(400).json({ message: "Carga de archivo invalida" });
    return;
  }

  if (error instanceof Error) {
    console.error(error);
  }
  response.status(500).json({ message: "Error interno del servidor" });
}
