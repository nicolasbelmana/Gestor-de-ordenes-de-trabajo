import { Counter } from "../models/Counter.js";
import { ApiError } from "../utils/ApiError.js";

export async function generateWorkOrderCode(date: Date = new Date()): Promise<string> {
  const year = date.getUTCFullYear();
  const key = `workOrder:${year}`;
  const counter = await Counter.findOneAndUpdate(
    { key },
    { $inc: { sequence: 1 } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  ).lean();

  if (!counter) {
    throw new ApiError(500, "No se pudo generar el codigo correlativo");
  }

  return `OT-${year}-${String(counter.sequence).padStart(4, "0")}`;
}
