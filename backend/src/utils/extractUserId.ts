import { Types } from "mongoose";

export function extractUserId(
  reference: Types.ObjectId | string | { _id?: Types.ObjectId | string } | null | undefined
): string | undefined {
  if (reference == null) return undefined;
  if (typeof reference === "string") return reference;
  if (reference instanceof Types.ObjectId) return reference.toString();
  if (reference._id instanceof Types.ObjectId) return reference._id.toString();
  if (typeof reference._id === "string") return reference._id;
  return undefined;
}
