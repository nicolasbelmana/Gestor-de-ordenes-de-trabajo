import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { User, type UserRole } from "../models/User.js";
import { ApiError } from "../utils/ApiError.js";

interface AccessTokenPayload {
  sub: string;
  rol: UserRole;
}

export async function requireAuth(request: Request, _response: Response, next: NextFunction): Promise<void> {
  const authorization = request.headers.authorization;
  if (!authorization?.startsWith("Bearer ")) {
    throw new ApiError(401, "Token requerido");
  }

  try {
    const payload = jwt.verify(authorization.slice(7), env.JWT_SECRET) as AccessTokenPayload;
    const user = await User.findOne({ _id: payload.sub, activo: true }).select("_id rol").lean();
    if (!user) {
      throw new ApiError(401, "Usuario no autorizado");
    }
    request.user = { id: user._id.toString(), rol: user.rol as UserRole };
    next();
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    throw new ApiError(401, "Token invalido");
  }
}
