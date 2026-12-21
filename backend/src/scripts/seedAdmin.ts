import dotenv from "dotenv";
import mongoose, { Types } from "mongoose";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createInitialAdminSchema } from "../schemas/user.schema.js";
import { hashPassword } from "../services/password.service.js";
import { User } from "../models/User.js";

const backendDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
dotenv.config({ path: resolve(backendDirectory, ".env"), override: false, quiet: true });
dotenv.config({ path: resolve(backendDirectory, "..", ".env"), override: false, quiet: true });

function validateMongoUri(uri: string | undefined): string {
  if (!uri?.trim()) {
    throw new Error("MONGODB_URI is required; set it in the environment or backend/.env.");
  }
  if (uri !== uri.trim()) {
    throw new Error("MONGODB_URI has leading or trailing whitespace; value omitted.");
  }

  let parsed: URL;
  try {
    parsed = new URL(uri);
  } catch {
    throw new Error("MONGODB_URI is not a valid MongoDB URI; value omitted.");
  }

  if (parsed.protocol !== "mongodb:" && parsed.protocol !== "mongodb+srv:") {
    throw new Error("MONGODB_URI must use mongodb:// or mongodb+srv://.");
  }
  if (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1" || parsed.hostname === "[::1]") {
    throw new Error("Refusing to seed against localhost; provide the intended Atlas MONGODB_URI.");
  }

  return uri;
}

async function seedAdmin(): Promise<void> {
  validateMongoUri(process.env.MONGODB_URI);
  const input = createInitialAdminSchema.parse({
    nombre: process.env.ADMIN_NAME,
    email: process.env.ADMIN_EMAIL,
    password: process.env.ADMIN_PASSWORD,
    rol: "JEFE",
    activo: true
  });
  const passwordHash = await hashPassword(input.password);

  try {
    const { connectDatabase } = await import("../config/database.js");
    await connectDatabase();
    const users = mongoose.connection.useDb("mtto").model("User", User.schema);
    const existing = await users.findOne({ email: input.email }).select("_id").lean();
    const jefeId = existing?._id ?? new Types.ObjectId();
    await users.updateOne(
      { _id: jefeId },
      {
        $set: {
          nombre: input.nombre,
          email: input.email,
          passwordHash,
          rol: "JEFE",
          activo: true,
          ownerJefeId: jefeId
        }
      },
      { upsert: true, runValidators: true }
    );
    console.info("Initial JEFE user created or updated in mtto.users");
  } finally {
    await mongoose.disconnect();
  }
}

seedAdmin().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Initial user seed failed");
  process.exitCode = 1;
});
