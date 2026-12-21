import type { Request, Response } from "express";
import type { CreateWorkOrderInput } from "../schemas/workOrder.schema.js";
import type { WorkOrderListFilters } from "../services/workOrder.service.js";
import type { UpdateWorkOrderInput } from "../schemas/workOrderUpdate.schema.js";
import type { RejectApprovalInput } from "../schemas/approval.schema.js";
import {
  approveStateChange,
  authorizeStateChangeDirectly,
  createWorkOrder,
  getWorkOrder,
  listWorkOrders,
  rejectStateChange,
  requestStateChange,
  toggleChecklistStep,
  updateMaterials,
  updateWorkOrder
} from "../services/workOrder.service.js";
import { ApiError } from "../utils/ApiError.js";
import { WorkOrder } from "../models/WorkOrder.js";

function requireRequestUser(request: Request): { id: string; rol: "JEFE" | "SUPERVISOR" | "TECNICO"; ownerJefeId: string } {
  if (!request.user) throw new ApiError(401, "Token requerido");
  return request.user;
}

export async function createWorkOrderController(request: Request, response: Response): Promise<void> {
  const order = await createWorkOrder(request.body as CreateWorkOrderInput, requireRequestUser(request));
  response.status(201).json(order);
}

export async function listWorkOrdersController(request: Request, response: Response): Promise<void> {
  const filters = request.query as unknown as WorkOrderListFilters;
  const result = await listWorkOrders(filters, requireRequestUser(request));
  response.json(result);
}

export async function getWorkOrderController(request: Request, response: Response): Promise<void> {
  const id = (request.params as { id: string }).id;
  const order = await getWorkOrder(id, requireRequestUser(request));
  response.json(order);
}

export async function updateWorkOrderController(request: Request, response: Response): Promise<void> {
  const id = (request.params as { id: string }).id;
  const order = await updateWorkOrder(id, request.body as UpdateWorkOrderInput, requireRequestUser(request));
  response.json(order);
}

export async function requestStateChangeController(request: Request, response: Response): Promise<void> {
  const id = (request.params as { id: string }).id;
  const body = request.body as { notaSolicitante?: string };
  const order = await requestStateChange(id, requireRequestUser(request), body.notaSolicitante);
  response.json(order);
}

export async function approveController(request: Request, response: Response): Promise<void> {
  const id = (request.params as { id: string }).id;
  const order = await approveStateChange(id, requireRequestUser(request));
  response.json(order);
}

export async function authorizeDirectlyController(request: Request, response: Response): Promise<void> {
  const id = (request.params as { id: string }).id;
  const order = await authorizeStateChangeDirectly(id, requireRequestUser(request));
  response.json(order);
}

export async function rejectController(request: Request, response: Response): Promise<void> {
  const id = (request.params as { id: string }).id;
  const body = request.body as RejectApprovalInput;
  const order = await rejectStateChange(id, requireRequestUser(request), body.observacion);
  response.json(order);
}

export async function pendingApprovalsController(request: Request, response: Response): Promise<void> {
  const user = requireRequestUser(request);
  const items = await WorkOrder.find({ ownerJefeId: user.ownerJefeId, "solicitudCambio.activa": true })
    .populate([
      { path: "creador", select: "nombre email rol", match: { ownerJefeId: user.ownerJefeId } },
      { path: "supervisorResponsable", select: "nombre email rol", match: { ownerJefeId: user.ownerJefeId } },
      { path: "tecnicosAsignados", select: "nombre email rol", match: { ownerJefeId: user.ownerJefeId } }
    ])
    .sort({ "solicitudCambio.fechaSolicitud": 1 })
    .lean();
  response.json({ items });
}

export async function toggleChecklistController(request: Request, response: Response): Promise<void> {
  const params = request.params as { id: string; stepId: string };
  const body = request.body as { completado: boolean };
  const order = await toggleChecklistStep(
    params.id,
    params.stepId,
    body.completado,
    requireRequestUser(request)
  );
  response.json(order);
}

export async function updateMaterialsController(request: Request, response: Response): Promise<void> {
  const id = (request.params as { id: string }).id;
  const body = request.body as { materialesHerramientas: CreateWorkOrderInput["materialesHerramientas"] };
  const order = await updateMaterials(id, body.materialesHerramientas, requireRequestUser(request));
  response.json(order);
}
