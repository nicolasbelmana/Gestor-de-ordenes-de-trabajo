import type { NextFunction, Request, Response } from "express";
import type { UserRole } from "../models/User.js";
import { ApiError } from "../utils/ApiError.js";

export function requireRoles(...roles: UserRole[]) {
  return (request: Request, _response: Response, next: NextFunction): void => {
    if (!request.user || !roles.includes(request.user.rol)) {
      throw new ApiError(403, "No tienes permiso para realizar esta accion");
    }
    next();
  };
}
