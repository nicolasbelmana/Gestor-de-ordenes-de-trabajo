import { model, Schema, type HydratedDocument, type InferSchemaType } from "mongoose";

export const workOrderStates = ["PREPARACION", "PROCESO", "TERMINADA"] as const;
export const priorities = ["BAJA", "MEDIA", "ALTA", "URGENTE"] as const;

const checklistItemSchema = new Schema({
  orden: { type: Number, required: true },
  instruccion: { type: String, required: true, trim: true },
  completado: { type: Boolean, default: false },
  completadoPor: { type: Schema.Types.ObjectId, ref: "User" },
  fechaCompletado: { type: Date }
});

const inventoryItemSchema = new Schema({
  nombre: { type: String, required: true, trim: true },
  tipo: { type: String, enum: ["MATERIAL", "HERRAMIENTA"], required: true },
  cantidad: { type: Number, required: true, min: 0 },
  unidad: { type: String, required: true, trim: true },
  condicion: { type: String, enum: ["DISPONIBLE_USAR", "FALTANTE_COMPRAR"], required: true },
  estadoCompra: { type: String, enum: ["NO_APLICA", "PENDIENTE_COMPRA", "COMPRADO"], required: true },
  costoEstimado: { type: Number, min: 0 },
  notas: { type: String, trim: true }
});

const photoSchema = new Schema({
  url: { type: String, required: true },
  storageKey: { type: String },
  categoria: { type: String, enum: ["ANTES", "DESPUES"], required: true },
  descripcion: { type: String, trim: true },
  subidoPor: { type: Schema.Types.ObjectId, ref: "User", required: true },
  fecha: { type: Date, default: Date.now }
});

const commentSchema = new Schema({
  autor: { type: Schema.Types.ObjectId, ref: "User", required: true },
  mensaje: { type: String, required: true, trim: true },
  fecha: { type: Date, default: Date.now }
});

const stateRequestSchema = new Schema({
  activa: { type: Boolean, default: false },
  estadoDestino: { type: String, enum: ["PROCESO", "TERMINADA"] },
  solicitadoPor: { type: Schema.Types.ObjectId, ref: "User" },
  fechaSolicitud: { type: Date },
  notaSolicitante: { type: String, trim: true }
});

const stateHistorySchema = new Schema({
  accion: { type: String, enum: ["APROBADO", "RECHAZADO"], required: true },
  estadoAnterior: { type: String, enum: workOrderStates, required: true },
  estadoDestino: { type: String, enum: ["PROCESO", "TERMINADA"], required: true },
  solicitadoPor: { type: Schema.Types.ObjectId, ref: "User", required: true },
  resueltoPor: { type: Schema.Types.ObjectId, ref: "User", required: true },
  fechaResolucion: { type: Date, default: Date.now },
  observacion: { type: String, trim: true }
});

const workOrderSchema = new Schema(
  {
    codigo: { type: String, required: true, immutable: true },
    ownerJefeId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    titulo: { type: String, required: true, trim: true },
    equipoSector: { type: String, required: true, trim: true },
    prioridad: { type: String, enum: priorities, required: true },
    descripcion: { type: String, required: true, trim: true },
    estado: { type: String, enum: workOrderStates, required: true, default: "PREPARACION" },
    fechaProgramadaInicio: { type: Date },
    fechaProgramadaFin: { type: Date },
    duracionDias: { type: Number, min: 1, max: 365 },
    googleCalendarEventId: { type: String },
    googleCalendarSyncEstado: { type: String, enum: ["no_configurado", "sincronizado", "error"] },
    googleCalendarError: { type: String, maxlength: 200 },
    creador: { type: Schema.Types.ObjectId, ref: "User", required: true },
    supervisorResponsable: { type: Schema.Types.ObjectId, ref: "User" },
    tecnicosAsignados: [{ type: Schema.Types.ObjectId, ref: "User" }],
    checklist: [checklistItemSchema],
    materialesHerramientas: [inventoryItemSchema],
    fotos: [photoSchema],
    comentarios: [commentSchema],
    solicitudCambio: { type: stateRequestSchema, default: { activa: false } },
    historialEstados: [stateHistorySchema],
    tiemposEtapa: {
      preparacionInicio: { type: Date, required: true },
      preparacionMs: { type: Number, min: 0 },
      procesoInicio: { type: Date },
      procesoMs: { type: Number, min: 0 }
    }
  },
  { timestamps: true }
);

workOrderSchema.index({ estado: 1, prioridad: 1, equipoSector: 1 });
workOrderSchema.index({ ownerJefeId: 1, codigo: 1 }, { unique: true });
workOrderSchema.index({ ownerJefeId: 1, createdAt: -1 });
workOrderSchema.index({ tecnicosAsignados: 1, creador: 1 });
workOrderSchema.index({ "solicitudCambio.activa": 1 });
workOrderSchema.index({ fechaProgramadaInicio: 1, fechaProgramadaFin: 1 });

export type WorkOrderDocument = HydratedDocument<InferSchemaType<typeof workOrderSchema>>;
export const WorkOrder = model("WorkOrder", workOrderSchema);
