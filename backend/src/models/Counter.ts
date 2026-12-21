import { model, Schema, type InferSchemaType } from "mongoose";

const counterSchema = new Schema(
  {
    key: { type: String, required: true },
    ownerJefeId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    sequence: { type: Number, required: true, default: 0, min: 0 }
  },
  { timestamps: true }
);

counterSchema.index({ ownerJefeId: 1, key: 1 }, { unique: true });

export type CounterDocument = InferSchemaType<typeof counterSchema>;
export const Counter = model("Counter", counterSchema);
