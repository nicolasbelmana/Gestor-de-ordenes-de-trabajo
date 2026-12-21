import { connectDatabase } from "../config/database.js";
import { env } from "../config/env.js";
import { User } from "../models/User.js";
import { hashPassword } from "../services/password.service.js";

async function seed(): Promise<void> {
  const password = process.env.DEV_SEED_PASSWORD;
  if (!password || password.length < 8 || password.length > 128) {
    throw new Error("DEV_SEED_PASSWORD must be between 8 and 128 characters");
  }

  await connectDatabase();

  const passwordHash = await hashPassword(password);
  await User.updateOne(
    { email: "jefe@mtto.local" },
    { $set: { nombre: "Jefe de Mantenimiento", passwordHash, rol: "JEFE", activo: true } },
    { upsert: true }
  );
  await User.updateOne(
    { email: "supervisor@mtto.local" },
    { $set: { nombre: "Supervisor de Planta", passwordHash, rol: "SUPERVISOR", activo: true } },
    { upsert: true }
  );
  await User.updateOne(
    { email: "tecnico@mtto.local" },
    { $set: { nombre: "Tecnico de Planta", passwordHash, rol: "TECNICO", activo: true } },
    { upsert: true }
  );

  console.log(`Seed listo con usuarios de prueba en ${env.NODE_ENV}`);
  process.exit(0);
}

seed().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
