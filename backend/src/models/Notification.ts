import { model, Schema, type InferSchemaType } from "mongoose";

export const notificationTypes = [
  "ASIGNACION",
  "REPORTE_TECNICO",
  "SOLICITUD_ESTADO",
  "APROBACION",
  "RECHAZO"
] as const;

const notificationSchema = new Schema(
  {
    destinatario: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    tipo: { type: String, enum: notificationTypes, required: true },
    workOrder: { type: Schema.Types.ObjectId, ref: "WorkOrder", required: true },
    titulo: { type: String, required: true, trim: true },
    mensaje: { type: String, required: true, trim: true },
    leida: { type: Boolean, default: false }
  },
  { timestamps: true }
);

notificationSchema.index({ destinatario: 1, leida: 1, createdAt: -1 });

export type NotificationDocument = InferSchemaType<typeof notificationSchema>;
export const Notification = model("Notification", notificationSchema);
