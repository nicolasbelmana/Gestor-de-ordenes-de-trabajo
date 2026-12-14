import bcrypt from "bcryptjs";
import { connectDatabase } from "../config/database.js";
import { env } from "../config/env.js";
import { User } from "../models/User.js";

async function seed(): Promise<void> {
  await connectDatabase();

  const passwordHash = await bcrypt.hash("MTTO2026!", 12);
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
