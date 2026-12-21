import type { Request, Response } from "express";
import { login } from "../services/auth.service.js";
import { User } from "../models/User.js";
import { ApiError } from "../utils/ApiError.js";
import type { LoginInput } from "../schemas/auth.schema.js";

export async function loginController(request: Request, response: Response): Promise<void> {
  const result = await login(request.body as LoginInput);
  response.json(result);
}

export async function meController(request: Request, response: Response): Promise<void> {
  if (!request.user) throw new ApiError(401, "Token requerido");
  const user = await User.findOne({ _id: request.user.id, ownerJefeId: request.user.ownerJefeId }).lean();
  if (!user) throw new ApiError(404, "Usuario no encontrado");
  response.json({
    id: user._id.toString(),
    nombre: user.nombre,
    email: user.email,
    rol: user.rol,
    activo: user.activo
  });
}
