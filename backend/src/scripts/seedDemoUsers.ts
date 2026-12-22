import mongoose, { Types } from "mongoose";
import { createInitialAdminSchema, createUserSchema } from "../schemas/user.schema.js";
import { hashPassword } from "../services/password.service.js";
import { User } from "../models/User.js";
import { connectDatabase } from "../config/database.js";

type UserSummary = {
  _id: Types.ObjectId;
  email: string;
  rol: string;
  ownerJefeId: Types.ObjectId;
};

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === "object"
    && error !== null
    && "code" in error
    && error.code === 11000;
}

async function seedDemoUsers(): Promise<void> {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Demo users can only be seeded outside production.");
  }

  const password = process.env.DEV_SEED_PASSWORD;
  if (!password) {
    throw new Error("Set DEV_SEED_PASSWORD before running the demo user seed.");
  }

  const jefeInput = createInitialAdminSchema.parse({
    nombre: "Jefe Demo",
    email: "jefe.demo@empresa.com",
    password,
    rol: "JEFE",
    activo: true
  });
  const memberInputs = [
    createUserSchema.parse({
      nombre: "Supervisor Demo",
      email: "supervisor.demo@empresa.com",
      password,
      rol: "SUPERVISOR",
      activo: true
    }),
    createUserSchema.parse({
      nombre: "Tecnico Demo",
      email: "tecnico.demo@empresa.com",
      password,
      rol: "TECNICO",
      activo: true
    })
  ];

  try {
    await connectDatabase();
    const users = mongoose.connection.useDb("mtto").model("User", User.schema);

    async function findUser(email: string) {
      const selectedFields = "_id email rol ownerJefeId";
      const exactMatch = await users.findOne({ email }).select(selectedFields).lean();
      if (exactMatch) {
        return exactMatch;
      }

      return users.findOne({
        $expr: {
          $eq: [
            { $toLower: { $trim: { input: { $ifNull: ["$email", ""] } } } },
            email
          ]
        }
      }).select(selectedFields).lean();
    }

    let jefe = await findUser(jefeInput.email);
    if (!jefe) {
      const jefeId = new Types.ObjectId();
      try {
        await users.create({
          _id: jefeId,
          nombre: jefeInput.nombre,
          email: jefeInput.email,
          passwordHash: await hashPassword(jefeInput.password),
          rol: jefeInput.rol,
          activo: jefeInput.activo,
          ownerJefeId: jefeId
        });
      } catch (error: unknown) {
        if (!isDuplicateKeyError(error)) {
          throw error;
        }
      }
      jefe = await findUser(jefeInput.email);
    }

    if (!jefe) {
      throw new Error("Could not find or create the demo JEFE.");
    }
    if (jefe.rol !== "JEFE" || jefe.ownerJefeId?.toString() !== jefe._id.toString()) {
      throw new Error("Existing demo JEFE has a conflicting role or ownerJefeId; no existing user was changed.");
    }

    for (const input of memberInputs) {
      if (await findUser(input.email)) {
        continue;
      }

      try {
        await users.create({
          nombre: input.nombre,
          email: input.email,
          passwordHash: await hashPassword(input.password),
          rol: input.rol,
          activo: input.activo,
          ownerJefeId: jefe._id
        });
      } catch (error: unknown) {
        if (!isDuplicateKeyError(error) || !(await findUser(input.email))) {
          throw error;
        }
      }
    }

    const summaries: UserSummary[] = [];
    for (const input of [jefeInput, ...memberInputs]) {
      const user = await findUser(input.email);
      if (!user) {
        throw new Error(`Could not find demo user ${input.email} after seeding.`);
      }
      summaries.push({
        _id: user._id,
        email: user.email,
        rol: user.rol,
        ownerJefeId: user.ownerJefeId
      });
    }

    console.info("Demo users in mtto.users (existing accounts were left unchanged):");
    console.info(JSON.stringify(
      summaries.map(({ _id, email, rol, ownerJefeId }) => ({
        _id: _id.toString(),
        email,
        role: rol,
        ownerJefeId: ownerJefeId?.toString() ?? null
      })),
      null,
      2
    ));
  } finally {
    await mongoose.disconnect();
  }
}

seedDemoUsers().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Demo user seed failed");
  process.exitCode = 1;
});
