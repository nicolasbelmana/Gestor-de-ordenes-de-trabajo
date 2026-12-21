import mongoose from "mongoose";
import { createUserSchema } from "../schemas/user.schema.js";
import { hashPassword } from "../services/password.service.js";
import { connectDatabase } from "../config/database.js";
import { User } from "../models/User.js";

async function seedAdmin(): Promise<void> {
  const input = createUserSchema.parse({
    nombre: process.env.SEED_ADMIN_NAME,
    email: process.env.SEED_ADMIN_EMAIL,
    password: process.env.SEED_ADMIN_PASSWORD,
    rol: "JEFE",
    activo: true
  });
  const passwordHash = await hashPassword(input.password);

  try {
    await connectDatabase();
    const users = mongoose.connection.useDb("mtto").model("User", User.schema);
    await users.findOneAndUpdate(
      { email: input.email },
      {
        $set: {
          nombre: input.nombre,
          email: input.email,
          passwordHash,
          rol: "JEFE",
          activo: true
        }
      },
      { upsert: true, new: true, runValidators: true }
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
