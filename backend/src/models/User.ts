import { model, Schema, type InferSchemaType } from "mongoose";

export const userRoles = ["JEFE", "SUPERVISOR", "TECNICO"] as const;
export type UserRole = (typeof userRoles)[number];

const userSchema = new Schema(
  {
    nombre: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    rol: { type: String, enum: userRoles, required: true },
    ownerJefeId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    activo: { type: Boolean, default: true }
  },
  { timestamps: true }
);

export type UserDocument = InferSchemaType<typeof userSchema>;
export const User = model("User", userSchema);
