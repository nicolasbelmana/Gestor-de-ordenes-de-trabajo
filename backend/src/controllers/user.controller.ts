import bcrypt from "bcryptjs";
import type { Request, Response } from "express";
import { User } from "../models/User.js";
import type { CreateUserInput } from "../schemas/user.schema.js";
import { ApiError } from "../utils/ApiError.js";

export async function listUsersController(_request: Request, response: Response): Promise<void> {
  const users = await User.find({ activo: true }).select("nombre email rol").sort({ nombre: 1 }).lean();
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
  const input = request.body as CreateUserInput;
  const existing = await User.findOne({ email: input.email }).lean();
  if (existing) throw new ApiError(409, "Ya existe un usuario con ese email");

  const passwordHash = await bcrypt.hash(input.password, 12);
  const user = await User.create({
    nombre: input.nombre,
    email: input.email,
    passwordHash,
    rol: input.rol,
    activo: input.activo
  });

  response.status(201).json({
    id: user._id.toString(),
    nombre: user.nombre,
    email: user.email,
    rol: user.rol,
    activo: user.activo
  });
}
