import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { User, type UserRole } from "../models/User.js";
import { ApiError } from "../utils/ApiError.js";

interface AccessTokenPayload {
  sub: string;
  rol: UserRole;
  ownerJefeId?: string;
}

export async function requireAuth(request: Request, _response: Response, next: NextFunction): Promise<void> {
  const authorization = request.headers.authorization;
  if (!authorization?.startsWith("Bearer ")) {
    throw new ApiError(401, "Token requerido");
  }

  try {
    const payload = jwt.verify(authorization.slice(7), env.JWT_SECRET) as AccessTokenPayload;
    const user = await User.findOne({ _id: payload.sub, activo: true }).select("_id rol ownerJefeId").lean();
    if (!user) {
      throw new ApiError(401, "Usuario no autorizado");
    }
    const id = user._id.toString();
    if (user.rol === "JEFE" && user.ownerJefeId?.toString() !== id) {
      throw new ApiError(403, "El scope de JEFE no esta correctamente configurado");
    }
    const ownerJefeId = user.rol === "JEFE" ? id : user.ownerJefeId?.toString();
    if (!ownerJefeId || (payload.ownerJefeId && payload.ownerJefeId !== ownerJefeId)) {
      throw new ApiError(403, "El usuario no tiene un scope de JEFE configurado");
    }
    if (user.rol !== "JEFE" && !await User.exists({ _id: ownerJefeId, rol: "JEFE", activo: true })) {
      throw new ApiError(403, "El scope de JEFE no esta disponible");
    }
    request.user = { id, rol: user.rol as UserRole, ownerJefeId };
    next();
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    throw new ApiError(401, "Token invalido");
  }
}
