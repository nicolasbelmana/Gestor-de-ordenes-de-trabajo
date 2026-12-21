import { Types, type FilterQuery } from "mongoose";
import { Notification } from "../models/Notification.js";
import { WorkOrder, type WorkOrderDocument } from "../models/WorkOrder.js";
import type { CreateWorkOrderInput } from "../schemas/workOrder.schema.js";
import type { UpdateWorkOrderInput } from "../schemas/workOrderUpdate.schema.js";
import type { UserRole } from "../models/User.js";
import { User } from "../models/User.js";
import { ApiError } from "../utils/ApiError.js";
import { generateWorkOrderCode } from "./counter.service.js";
import { extractUserId } from "../utils/extractUserId.js";
import { calendarService } from "./calendarService.js";

interface AuthUser {
  id: string;
  rol: UserRole;
  ownerJefeId: string;
}

export interface WorkOrderListFilters {
  page: number;
  limit: number;
  estado?: "PREPARACION" | "PROCESO" | "TERMINADA";
  prioridad?: "BAJA" | "MEDIA" | "ALTA" | "URGENTE";
  equipoSector?: string;
  tecnico?: string;
  pendientesAprobacion?: "true" | "false";
  busqueda?: string;
  fechaDesde?: Date;
  fechaHasta?: Date;
}

export async function createWorkOrder(input: CreateWorkOrderInput, user: AuthUser): Promise<WorkOrderDocument> {
  if (user.rol === "TECNICO" && (
    input.fechaProgramadaInicio instanceof Date
    || input.fechaProgramadaFin instanceof Date
    || typeof input.duracionDias === "number"
  )) {
    throw new ApiError(403, "Los tecnicos no pueden programar una orden");
  }

  const supervisorId = user.rol === "SUPERVISOR"
    ? input.supervisorResponsable ?? user.id
    : input.supervisorResponsable;
  await validateAssignments(
    user.rol === "TECNICO" ? undefined : supervisorId,
    user.rol === "TECNICO" ? [] : input.tecnicosAsignados,
    user.ownerJefeId
  );
  if (user.rol === "TECNICO") {
    const code = await generateWorkOrderCode(user.ownerJefeId);
    const order = await WorkOrder.create({
      codigo: code,
      ownerJefeId: new Types.ObjectId(user.ownerJefeId),
      titulo: input.titulo,
      equipoSector: input.equipoSector,
      prioridad: input.prioridad,
      descripcion: input.descripcion,
      estado: "PREPARACION",
      creador: new Types.ObjectId(user.id),
      tecnicosAsignados: [],
      checklist: input.checklist,
      materialesHerramientas: input.materialesHerramientas,
      tiemposEtapa: { preparacionInicio: new Date() }
    });

    await notifyChiefs(
      user.ownerJefeId,
      order._id,
      "REPORTE_TECNICO",
      "Nuevo reporte de falla",
      `Se reporto ${order.codigo}: ${order.titulo}`
    );
    return order;
  }

  const code = await generateWorkOrderCode(user.ownerJefeId);
  const order = await WorkOrder.create({
    codigo: code,
    ownerJefeId: new Types.ObjectId(user.ownerJefeId),
    titulo: input.titulo,
    equipoSector: input.equipoSector,
    prioridad: input.prioridad,
    descripcion: input.descripcion,
    estado: "PREPARACION",
    creador: new Types.ObjectId(user.id),
    ...(supervisorId ? { supervisorResponsable: new Types.ObjectId(supervisorId) } : {}),
    tecnicosAsignados: input.tecnicosAsignados.map((id) => new Types.ObjectId(id)),
    checklist: input.checklist,
    materialesHerramientas: input.materialesHerramientas,
    ...(input.fechaProgramadaInicio instanceof Date ? { fechaProgramadaInicio: input.fechaProgramadaInicio } : {}),
    ...(input.fechaProgramadaFin instanceof Date ? { fechaProgramadaFin: input.fechaProgramadaFin } : {}),
    ...(typeof input.duracionDias === "number" ? { duracionDias: input.duracionDias } : {}),
    tiemposEtapa: { preparacionInicio: new Date() }
  });
  await synchronizeCalendar(order);
  await notifyAssignees(
    user.ownerJefeId,
    order._id,
    [supervisorId, ...input.tecnicosAsignados].filter((id): id is string => Boolean(id)),
    order.codigo,
    order.titulo
  );
  return order;
}

export async function listWorkOrders(filters: WorkOrderListFilters, user: AuthUser): Promise<{ items: WorkOrderDocument[]; total: number }> {
  const filter: FilterQuery<WorkOrderDocument> = { ownerJefeId: new Types.ObjectId(user.ownerJefeId) };

  if (user.rol === "TECNICO") {
    const userObjectId = new Types.ObjectId(user.id);
    filter.$or = [
      { creador: userObjectId },
      { tecnicosAsignados: userObjectId }
    ];
  }

  if (filters.estado) filter.estado = filters.estado;
  if (filters.prioridad) filter.prioridad = filters.prioridad;
  if (filters.equipoSector) filter.equipoSector = filters.equipoSector;
  if (filters.tecnico) filter.tecnicosAsignados = new Types.ObjectId(filters.tecnico);
  if (filters.pendientesAprobacion === "true") filter["solicitudCambio.activa"] = true;
  if (filters.pendientesAprobacion === "false") filter["solicitudCambio.activa"] = { $ne: true };
  if (filters.busqueda) {
    const search = { $regex: filters.busqueda, $options: "i" };
    filter.$and = [
      filter.$and ?? {},
      { $or: [{ codigo: search }, { titulo: search }] }
    ];
  }
  if (filters.fechaDesde && filters.fechaHasta) {
    filter.$and = [
      ...(filter.$and ?? []),
      {
        fechaProgramadaInicio: { $lte: filters.fechaHasta },
        fechaProgramadaFin: { $gte: filters.fechaDesde }
      }
    ];
  }

  const skip = (filters.page - 1) * filters.limit;
  const scopedUserPopulate = [
    { path: "creador", select: "nombre email rol", match: { ownerJefeId: user.ownerJefeId } },
    { path: "supervisorResponsable", select: "nombre email rol", match: { ownerJefeId: user.ownerJefeId } },
    { path: "tecnicosAsignados", select: "nombre email rol", match: { ownerJefeId: user.ownerJefeId } }
  ];
  const [items, total] = await Promise.all([
    WorkOrder.find(filter).populate(scopedUserPopulate).sort({ createdAt: -1 }).skip(skip).limit(filters.limit).lean(),
    WorkOrder.countDocuments(filter)
  ]);
  return { items: items as WorkOrderDocument[], total };
}

export async function getWorkOrder(id: string, user: AuthUser): Promise<WorkOrderDocument> {
  const order = await WorkOrder.findOne({ _id: id, ownerJefeId: user.ownerJefeId })
    .populate([
      { path: "creador", select: "nombre email rol", match: { ownerJefeId: user.ownerJefeId } },
      { path: "supervisorResponsable", select: "nombre email rol", match: { ownerJefeId: user.ownerJefeId } },
      { path: "tecnicosAsignados", select: "nombre email rol", match: { ownerJefeId: user.ownerJefeId } }
    ])
    .lean();
  if (!order) throw new ApiError(404, "Orden de trabajo no encontrada");

  if (user.rol === "TECNICO") {
    const allowed = extractUserId(order.creador) === user.id
      || order.tecnicosAsignados.some((value) => extractUserId(value) === user.id);
    if (!allowed) throw new ApiError(403, "Sin acceso a esta orden");
  }

  return order as WorkOrderDocument;
}

export async function updateWorkOrder(id: string, input: UpdateWorkOrderInput, user: AuthUser): Promise<WorkOrderDocument> {
  if (user.rol === "TECNICO") throw new ApiError(403, "Los tecnicos no pueden editar la cabecera");

  const order = await WorkOrder.findOne({ _id: id, ownerJefeId: user.ownerJefeId });
  if (!order) throw new ApiError(404, "Orden de trabajo no encontrada");

  if ("estado" in input || "historialEstados" in input || "solicitudCambio" in input || "tiemposEtapa" in input) {
    throw new ApiError(400, "El estado solo puede cambiarse mediante aprobaciones");
  }

  await validateAssignments(input.supervisorResponsable, input.tecnicosAsignados, user.ownerJefeId);
  const previousAssignees = new Set([
    ...(order.supervisorResponsable ? [order.supervisorResponsable.toString()] : []),
    ...order.tecnicosAsignados.map((technician) => technician.toString())
  ]);
  const nextAssignees = [
    ...(input.supervisorResponsable ? [input.supervisorResponsable] : []),
    ...(input.tecnicosAsignados ?? order.tecnicosAsignados.map((technician) => technician.toString()))
  ];
  const newlyAssigned = nextAssignees.filter((assignee) => !previousAssignees.has(assignee));

  if (input.checklist) {
    const currentSteps = new Map(order.checklist.map((step) => [step._id.toString(), step]));
    order.set("checklist", input.checklist.map((step) => {
      const current = step._id ? currentSteps.get(step._id) : undefined;
      return current
        ? {
            _id: current._id,
            orden: step.orden,
            instruccion: step.instruccion,
            completado: current.completado,
            completadoPor: current.completadoPor,
            fechaCompletado: current.fechaCompletado
          }
        : { orden: step.orden, instruccion: step.instruccion, completado: false };
    }));
  }
  const {
    checklist,
    fechaProgramadaInicio,
    fechaProgramadaFin,
    duracionDias,
    ...fields
  } = input;
  Object.assign(order, fields);
  const scheduleUpdated = Object.hasOwn(input, "fechaProgramadaInicio")
    || Object.hasOwn(input, "fechaProgramadaFin")
    || Object.hasOwn(input, "duracionDias");
  if (scheduleUpdated) {
    const clearSchedule = fechaProgramadaInicio === null && fechaProgramadaFin === null;
    order.set({
      fechaProgramadaInicio: clearSchedule ? undefined : fechaProgramadaInicio,
      fechaProgramadaFin: clearSchedule ? undefined : fechaProgramadaFin,
      duracionDias: clearSchedule ? undefined : duracionDias
    });
  }
  await order.save();
  await synchronizeCalendar(order);
  if (newlyAssigned.length > 0) {
    await notifyAssignees(user.ownerJefeId, order._id, newlyAssigned, order.codigo, order.titulo);
  }
  return order;
}

async function synchronizeCalendar(order: WorkOrderDocument): Promise<void> {
  let result;
  try {
    result = await calendarService.syncWorkOrder({
      workOrderId: order._id.toString(),
      codigo: order.codigo,
      titulo: order.titulo,
      descripcion: order.descripcion,
      ...(order.fechaProgramadaInicio ? { fechaProgramadaInicio: order.fechaProgramadaInicio } : {}),
      ...(order.fechaProgramadaFin ? { fechaProgramadaFin: order.fechaProgramadaFin } : {}),
      ...(order.googleCalendarEventId ? { googleCalendarEventId: order.googleCalendarEventId } : {})
    });
  } catch (error) {
    console.error("Google Calendar synchronization failed", {
      workOrderId: order._id.toString(),
      errorName: error instanceof Error ? error.name : "UnknownError"
    });
    result = {
      estado: "error" as const,
      ...(order.googleCalendarEventId ? { googleCalendarEventId: order.googleCalendarEventId } : {}),
      error: "No se pudo sincronizar con Google Calendar"
    };
  }

  order.set({
    googleCalendarSyncEstado: result.estado,
    googleCalendarError: result.error,
    googleCalendarEventId: result.googleCalendarEventId
  });
  try {
    await order.save();
  } catch (error) {
    console.error("Google Calendar status could not be persisted", {
      workOrderId: order._id.toString(),
      errorName: error instanceof Error ? error.name : "UnknownError"
    });
  }
}

export async function requestStateChange(id: string, user: AuthUser, note?: string): Promise<WorkOrderDocument> {
  if (user.rol === "JEFE") throw new ApiError(403, "El JEFE resuelve estados desde la bandeja");

  const order = await WorkOrder.findOne({ _id: id, ownerJefeId: user.ownerJefeId });
  if (!order) throw new ApiError(404, "Orden de trabajo no encontrada");

  const canManage = user.rol === "SUPERVISOR"
    || order.tecnicosAsignados.some((value) => extractUserId(value) === user.id);
  if (!canManage) throw new ApiError(403, "No estas autorizado para solicitar el cambio");
  if (order.solicitudCambio?.activa) throw new ApiError(409, "Ya existe una solicitud activa");
  if (order.estado === "TERMINADA") throw new ApiError(409, "La orden ya esta terminada");

  const requestedState = order.estado;
  const stateRequest = {
    activa: true,
    estadoDestino: requestedState === "PREPARACION" ? "PROCESO" : "TERMINADA",
    solicitadoPor: new Types.ObjectId(user.id),
    fechaSolicitud: new Date(),
    ...(note ? { notaSolicitante: note } : {})
  } as const;
  const updatedOrder = await WorkOrder.findOneAndUpdate(
    { _id: id, ownerJefeId: user.ownerJefeId, estado: requestedState, "solicitudCambio.activa": { $ne: true } },
    { $set: { solicitudCambio: stateRequest } },
    { new: true }
  );
  if (!updatedOrder) throw new ApiError(409, "La solicitud ya fue creada o la orden cambio de estado");

  await notifyChiefs(
    user.ownerJefeId,
    updatedOrder._id,
    "SOLICITUD_ESTADO",
    "Nueva solicitud de cambio de estado",
    `${updatedOrder.codigo} solicita pasar a ${stateRequest.estadoDestino}`
  );
  return updatedOrder;
}

export async function approveStateChange(id: string, user: AuthUser): Promise<WorkOrderDocument> {
  if (user.rol !== "JEFE") throw new ApiError(403, "Solo el JEFE puede aprobar");
  const order = await WorkOrder.findOne({ _id: id, ownerJefeId: user.ownerJefeId, "solicitudCambio.activa": true });
  if (!order) throw new ApiError(409, "No hay una solicitud activa que aprobar");

  const destination = order.solicitudCambio?.estadoDestino;
  const previous = order.estado;
  if (!destination || (destination !== "PROCESO" && destination !== "TERMINADA")) {
    throw new ApiError(409, "Solicitud invalida");
  }

  const now = new Date();
  if (previous === "PREPARACION" && destination === "PROCESO") {
    if (!order.tiemposEtapa?.preparacionInicio) {
      throw new ApiError(409, "La etapa PREPARACION no tiene fecha de inicio");
    }
  }
  if (previous === "PROCESO" && destination === "TERMINADA") {
    const start = order.tiemposEtapa?.procesoInicio;
    if (!start) throw new ApiError(409, "La etapa PROCESO no tiene fecha de inicio");
  }

  const historyItem = {
    accion: "APROBADO",
    estadoAnterior: previous,
    estadoDestino: destination,
    solicitadoPor: order.solicitudCambio.solicitadoPor,
    resueltoPor: new Types.ObjectId(user.id),
    fechaResolucion: now
  };

  const resolved = await WorkOrder.findOneAndUpdate(
    { _id: id, ownerJefeId: user.ownerJefeId, "solicitudCambio.activa": true, estado: previous },
    {
      $set: {
        estado: destination,
        solicitudCambio: { activa: false },
        ...(previous === "PREPARACION" && destination === "PROCESO"
          ? {
              "tiemposEtapa.preparacionMs": Math.max(
                0,
                now.getTime() - (order.tiemposEtapa?.preparacionInicio?.getTime() ?? now.getTime())
              ),
              "tiemposEtapa.procesoInicio": now
            }
          : {}),
        ...(previous === "PROCESO" && destination === "TERMINADA"
          ? {
              "tiemposEtapa.procesoMs": Math.max(
                0,
                now.getTime() - (order.tiemposEtapa?.procesoInicio?.getTime() ?? now.getTime())
              )
            }
          : {})
      },
      $push: { historialEstados: historyItem }
    },
    { new: true }
  );
  if (!resolved) throw new ApiError(409, "La solicitud ya fue resuelta");

  await notifyResponsible(
    resolved,
    "APROBACION",
    "Solicitud aprobada",
    `${resolved.codigo} paso a ${destination}`
  );
  return resolved;
}

export async function rejectStateChange(id: string, user: AuthUser, observation: string): Promise<WorkOrderDocument> {
  if (user.rol !== "JEFE") throw new ApiError(403, "Solo el JEFE puede rechazar");

  const order = await WorkOrder.findOne({ _id: id, ownerJefeId: user.ownerJefeId, "solicitudCambio.activa": true });
  if (!order) throw new ApiError(409, "No hay una solicitud activa que rechazar");

  const destination = order.solicitudCambio?.estadoDestino;
  if (!destination) throw new ApiError(409, "Solicitud invalida");

  const previous = order.estado;
  const resolved = await WorkOrder.findOneAndUpdate(
    { _id: id, ownerJefeId: user.ownerJefeId, "solicitudCambio.activa": true, estado: previous },
    {
      $set: { solicitudCambio: { activa: false } },
      $push: {
        historialEstados: {
          accion: "RECHAZADO",
          estadoAnterior: previous,
          estadoDestino: destination,
          solicitadoPor: order.solicitudCambio.solicitadoPor,
          resueltoPor: new Types.ObjectId(user.id),
          fechaResolucion: new Date(),
          observacion: observation
        }
      }
    },
    { new: true }
  );
  if (!resolved) throw new ApiError(409, "La solicitud ya fue resuelta");

  await notifyResponsible(
    resolved,
    "RECHAZO",
    "Solicitud rechazada",
    `${resolved.codigo}: ${observation}`
  );
  return resolved;
}

export async function toggleChecklistStep(
  workOrderId: string,
  stepId: string,
  completed: boolean,
  user: AuthUser
): Promise<WorkOrderDocument> {
  const order = await WorkOrder.findOne({ _id: workOrderId, ownerJefeId: user.ownerJefeId });
  if (!order) throw new ApiError(404, "Orden de trabajo no encontrada");
  if (order.estado !== "PROCESO") throw new ApiError(409, "El checklist solo se ejecuta en PROCESO");

  const allowed = user.rol === "JEFE"
    || user.rol === "SUPERVISOR"
    || order.tecnicosAsignados.some((technician) => extractUserId(technician) === user.id);
  if (!allowed) throw new ApiError(403, "Sin acceso a esta orden");

  const step = order.checklist.find((item) => item._id?.toString() === stepId);
  if (!step) throw new ApiError(404, "Paso no encontrado");

  step.completado = completed;
  step.completadoPor = new Types.ObjectId(user.id);
  step.fechaCompletado = completed ? new Date() : null;
  await order.save();
  return order;
}

export async function updateMaterials(
  workOrderId: string,
  materials: CreateWorkOrderInput["materialesHerramientas"],
  user: AuthUser
): Promise<WorkOrderDocument> {
  const order = await WorkOrder.findOne({ _id: workOrderId, ownerJefeId: user.ownerJefeId });
  if (!order) throw new ApiError(404, "Orden de trabajo no encontrada");
  if (user.rol === "TECNICO") {
    const assigned = order.tecnicosAsignados.some((technician) => extractUserId(technician) === user.id);
    if (!assigned) throw new ApiError(403, "Sin acceso a esta orden");
    const normalize = (item: CreateWorkOrderInput["materialesHerramientas"][number]) => ({
      nombre: item.nombre,
      tipo: item.tipo,
      cantidad: item.cantidad,
      unidad: item.unidad,
      condicion: item.condicion,
      estadoCompra: item.estadoCompra,
      ...(item.costoEstimado != null ? { costoEstimado: item.costoEstimado } : {}),
      ...(item.notas != null ? { notas: item.notas } : {})
    });
    const currentItems = order.materialesHerramientas.map((item) => normalize({
      nombre: item.nombre,
      tipo: item.tipo,
      cantidad: item.cantidad,
      unidad: item.unidad,
      condicion: item.condicion,
      estadoCompra: item.estadoCompra,
      ...(item.costoEstimado != null ? { costoEstimado: item.costoEstimado } : {}),
      ...(item.notas != null ? { notas: item.notas } : {})
    }));
    const requestedItems = materials.map(normalize);
    const unchanged = materials.length === currentItems.length
      && requestedItems.every((item, index) => JSON.stringify(item) === JSON.stringify(currentItems[index]));
    const appendOnlyMissing = materials.length >= currentItems.length
      && currentItems.every((item, index) => JSON.stringify(requestedItems[index]) === JSON.stringify(item))
      && materials.slice(currentItems.length).every(
        (item) => item.condicion === "FALTANTE_COMPRAR" && item.estadoCompra === "PENDIENTE_COMPRA"
      );
    if (!unchanged && !appendOnlyMissing) {
      throw new ApiError(403, "El tecnico solo puede reportar nuevos faltantes de compra");
    }
  }

  order.set("materialesHerramientas", materials);
  await order.save();
  return order;
}

export async function authorizeStateChangeDirectly(id: string, user: AuthUser): Promise<WorkOrderDocument> {
  if (user.rol !== "JEFE") throw new ApiError(403, "Solo el JEFE puede autorizar directamente");
  const order = await WorkOrder.findOne({
    _id: id,
    ownerJefeId: user.ownerJefeId,
    "solicitudCambio.activa": { $ne: true }
  });
  if (!order) throw new ApiError(404, "Orden inexistente o con solicitud activa");
  if (order.estado === "TERMINADA") throw new ApiError(409, "La orden ya esta terminada");

  const from = order.estado;
  const to = from === "PREPARACION" ? "PROCESO" : "TERMINADA";
  const now = new Date();
  const preparationStart = order.tiemposEtapa?.preparacionInicio;
  const processStart = order.tiemposEtapa?.procesoInicio;
  if (from === "PREPARACION" && !preparationStart) throw new ApiError(409, "La etapa PREPARACION no tiene fecha de inicio");
  if (from === "PROCESO" && !processStart) throw new ApiError(409, "La etapa PROCESO no tiene fecha de inicio");
  const preparationDuration = Math.max(0, now.getTime() - (preparationStart?.getTime() ?? now.getTime()));
  const processDuration = Math.max(0, now.getTime() - (processStart?.getTime() ?? now.getTime()));

  const resolved = await WorkOrder.findOneAndUpdate(
    { _id: id, ownerJefeId: user.ownerJefeId, estado: from, "solicitudCambio.activa": { $ne: true } },
    {
      $set: {
        estado: to,
        solicitudCambio: { activa: false },
        ...(from === "PREPARACION"
          ? {
              "tiemposEtapa.preparacionMs": preparationDuration,
              "tiemposEtapa.procesoInicio": now
            }
          : {
              "tiemposEtapa.procesoMs": processDuration
            })
      },
      $push: {
        historialEstados: {
          accion: "APROBADO",
          estadoAnterior: from,
          estadoDestino: to,
          solicitadoPor: new Types.ObjectId(user.id),
          resueltoPor: new Types.ObjectId(user.id),
          fechaResolucion: now,
          observacion: "Autorizacion directa del JEFE"
        }
      }
    },
    { new: true }
  );
  if (!resolved) throw new ApiError(409, "La orden cambio concurrentemente; recargue e intente nuevamente");
  await notifyResponsible(resolved, "APROBACION", "Estado autorizado por el JEFE", `${resolved.codigo} paso a ${to}`);
  return resolved;
}

async function validateAssignments(
  supervisorId: string | null | undefined,
  technicianIds: readonly string[] | undefined,
  ownerJefeId: string
): Promise<void> {
  const ids = [...new Set([...(supervisorId ? [supervisorId] : []), ...(technicianIds ?? [])])];
  if (ids.length === 0) return;
  const users = await User.find({
    _id: { $in: ids },
    ownerJefeId,
    activo: true
  }).select("_id rol").lean();
  if (users.length !== ids.length) throw new ApiError(400, "Una o mas asignaciones no corresponden a usuarios activos");

  const rolesById = new Map(users.map((user) => [user._id.toString(), user.rol]));
  if (supervisorId && rolesById.get(supervisorId) !== "SUPERVISOR") {
    throw new ApiError(400, "El responsable debe tener rol SUPERVISOR");
  }
  for (const technicianId of technicianIds ?? []) {
    if (rolesById.get(technicianId) !== "TECNICO") {
      throw new ApiError(400, "Los tecnicos asignados deben tener rol TECNICO");
    }
  }
}

async function notifyChiefs(
  ownerJefeId: string,
  workOrderId: Types.ObjectId,
  type: "REPORTE_TECNICO" | "SOLICITUD_ESTADO",
  titulo: string,
  mensaje: string
): Promise<void> {
  const chiefs = await User.find({ _id: ownerJefeId, rol: "JEFE", activo: true }).select("_id").lean();
  await Notification.insertMany(
    chiefs.map((chief) => ({
      destinatario: chief._id,
      ownerJefeId: new Types.ObjectId(ownerJefeId),
      tipo: type,
      workOrder: workOrderId,
      titulo,
      mensaje,
      leida: false
    }))
  );
}

async function notifyAssignees(
  ownerJefeId: string,
  workOrderId: Types.ObjectId,
  userIds: readonly string[],
  code: string,
  title: string
): Promise<void> {
  const recipients = [...new Set(userIds)];
  if (recipients.length === 0) return;
  await Notification.insertMany(
    recipients.map((recipient) => ({
      destinatario: new Types.ObjectId(recipient),
      ownerJefeId: new Types.ObjectId(ownerJefeId),
      tipo: "ASIGNACION",
      workOrder: workOrderId,
      titulo: "Nueva asignacion de orden",
      mensaje: `Se te asigno ${code}: ${title}`,
      leida: false
    }))
  );
}

async function notifyResponsible(
  order: WorkOrderDocument,
  type: "APROBACION" | "RECHAZO",
  titulo: string,
  mensaje: string
): Promise<void> {
  const ids = new Set<string>();
  ids.add(order.creador.toString());
  if (order.supervisorResponsable) ids.add(order.supervisorResponsable.toString());
  for (const technician of order.tecnicosAsignados) ids.add(technician.toString());

  await Notification.insertMany(
    [...ids].map((recipient) => ({
      destinatario: new Types.ObjectId(recipient),
      ownerJefeId: order.ownerJefeId,
      tipo: type,
      workOrder: order._id,
      titulo,
      mensaje,
      leida: false
    }))
  );
}
