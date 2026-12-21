import jwt, { type SignOptions } from "jsonwebtoken";
import { env } from "../config/env.js";
import { User } from "../models/User.js";
import type { LoginInput } from "../schemas/auth.schema.js";
import { verifyPassword } from "./password.service.js";
import { ApiError } from "../utils/ApiError.js";

export async function login(input: LoginInput): Promise<{ token: string; user: { id: string; nombre: string; email: string; rol: "JEFE" | "SUPERVISOR" | "TECNICO" } }> {
  const user = await User.findOne({ email: input.email, activo: true }).select("+passwordHash").lean();
  if (!user) {
    throw new ApiError(401, "Credenciales invalidas");
  }

  const validPassword = await verifyPassword(input.password, user.passwordHash);
  if (!validPassword) {
    throw new ApiError(401, "Credenciales invalidas");
  }
  const id = user._id.toString();
  const storedOwnerJefeId = user.ownerJefeId?.toString();
  if (user.rol === "JEFE" && storedOwnerJefeId !== id) {
    throw new ApiError(403, "El scope de JEFE no esta correctamente configurado");
  }
  const ownerJefeId = user.rol === "JEFE" ? id : storedOwnerJefeId;
  if (!ownerJefeId) throw new ApiError(403, "El usuario no tiene un scope de JEFE configurado");

  const token = jwt.sign(
    {
      sub: user._id.toString(),
      rol: user.rol,
      ownerJefeId
    },
    env.JWT_SECRET,
    { expiresIn: env.JWT_EXPIRES_IN } as SignOptions
  );

  return {
    token,
    user: {
      id: user._id.toString(),
      nombre: user.nombre,
      email: user.email,
      rol: user.rol
    }
  };
}
