import { model, Schema, type InferSchemaType } from "mongoose";

const counterSchema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    sequence: { type: Number, required: true, default: 0, min: 0 }
  },
  { timestamps: true }
);

export type CounterDocument = InferSchemaType<typeof counterSchema>;
export const Counter = model("Counter", counterSchema);
