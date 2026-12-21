import type { Request, Response } from "express";
import { User } from "../models/User.js";
import type { CreateUserInput } from "../schemas/user.schema.js";
import { hashPassword } from "../services/password.service.js";
import { ApiError } from "../utils/ApiError.js";

export async function listUsersController(request: Request, response: Response): Promise<void> {
  if (!request.user) throw new ApiError(401, "Token requerido");
  const users = await User.find({
    ownerJefeId: request.user.ownerJefeId,
    activo: true,
    rol: { $in: ["SUPERVISOR", "TECNICO"] }
  })
    .select("nombre email rol")
    .sort({ nombre: 1 })
    .lean();
  response.json({
    items: users.map((user) => ({
      _id: user._id.toString(),
      nombre: user.nombre,
      email: user.email,
      rol: user.rol
    }))
  });
}

export async function createUserController(request: Request, response: Response): Promise<void> {
  if (!request.user) throw new ApiError(401, "Token requerido");
  const input = request.body as CreateUserInput;
  const email = input.email.trim().toLowerCase();
  const existing = await User.findOne({ email }).lean();
  if (existing) throw new ApiError(409, "Ya existe un usuario con ese email");

  const passwordHash = await hashPassword(input.password);
  try {
    const user = await User.create({
      nombre: input.nombre,
      email,
      passwordHash,
      rol: input.rol,
      activo: input.activo,
      ownerJefeId: request.user.ownerJefeId
    });

    response.status(201).json({
      id: user._id.toString(),
      nombre: user.nombre,
      email: user.email,
      rol: user.rol,
      activo: user.activo
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw new ApiError(409, "Ya existe un usuario con ese email");
    }
    throw error;
  }
}

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === "object"
    && error !== null
    && "code" in error
    && error.code === 11000;
}
