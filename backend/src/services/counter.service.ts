import { Counter } from "../models/Counter.js";
import { ApiError } from "../utils/ApiError.js";
import { Types } from "mongoose";

export async function generateWorkOrderCode(ownerJefeId: string, date: Date = new Date()): Promise<string> {
  const year = date.getUTCFullYear();
  const key = `workOrder:${year}`;
  const filter = { ownerJefeId: new Types.ObjectId(ownerJefeId), key };
  let sequence: number | undefined;
  try {
    const counter = await Counter.findOneAndUpdate(
      filter,
      { $inc: { sequence: 1 } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean();
    sequence = counter?.sequence;
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;
    const counter = await Counter.findOneAndUpdate(filter, { $inc: { sequence: 1 } }, { new: true }).lean();
    sequence = counter?.sequence;
  }

  if (sequence === undefined) {
    throw new ApiError(500, "No se pudo generar el codigo correlativo");
  }

  return `OT-${year}-${String(sequence).padStart(4, "0")}`;
}

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === "object"
    && error !== null
    && "code" in error
    && error.code === 11000;
}
