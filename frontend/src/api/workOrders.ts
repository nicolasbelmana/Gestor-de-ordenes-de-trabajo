import { api } from "./client";
import type {
  CreateWorkOrderContract,
  UpdateWorkOrderContract,
  UserOptionContract,
  WorkOrderContract
} from "../types/contracts";

export async function listWorkOrders(params: Record<string, string | number | boolean>): Promise<{ items: WorkOrderContract[]; total: number }> {
  const response = await api.get<{ items: WorkOrderContract[]; total: number }>("/work-orders", { params });
  return response.data;
}

export async function listCalendarWorkOrders(
  params: Record<string, string | number | boolean>
): Promise<{ items: WorkOrderContract[]; total: number }> {
  const firstPage = await listWorkOrders({ ...params, page: 1, limit: 100 });
  const pageCount = Math.ceil(firstPage.total / 100);
  if (pageCount <= 1) return firstPage;

  const remainingPages = await Promise.all(
    Array.from({ length: pageCount - 1 }, (_unused, index) =>
      listWorkOrders({ ...params, page: index + 2, limit: 100 })
    )
  );
  return {
    items: [...firstPage.items, ...remainingPages.flatMap((page) => page.items)],
    total: firstPage.total
  };
}

export async function getWorkOrder(id: string): Promise<WorkOrderContract> {
  const response = await api.get<WorkOrderContract>(`/work-orders/${id}`);
  return response.data;
}

export async function createWorkOrder(input: CreateWorkOrderContract): Promise<WorkOrderContract> {
  const response = await api.post<WorkOrderContract>("/work-orders", input);
  return response.data;
}

export async function updateWorkOrder(id: string, input: UpdateWorkOrderContract): Promise<WorkOrderContract> {
  const response = await api.patch<WorkOrderContract>(`/work-orders/${id}`, input);
  return response.data;
}

export async function getAssignableUsers(): Promise<UserOptionContract[]> {
  const response = await api.get<{ items: UserOptionContract[] }>("/users");
  return response.data.items;
}

export async function updateWorkOrderMaterials(
  id: string,
  materialesHerramientas: CreateWorkOrderContract["materialesHerramientas"]
): Promise<WorkOrderContract> {
  const response = await api.patch<WorkOrderContract>(`/work-orders/${id}/materials`, { materialesHerramientas });
  return response.data;
}

export async function getPendingApprovals(): Promise<{ items: WorkOrderContract[] }> {
  const response = await api.get<{ items: WorkOrderContract[] }>("/approvals/pending");
  return response.data;
}

export async function approveWorkOrder(id: string): Promise<WorkOrderContract> {
  const response = await api.post<WorkOrderContract>(`/approvals/${id}/approve`);
  return response.data;
}

export async function rejectWorkOrder(id: string, observacion: string): Promise<WorkOrderContract> {
  const response = await api.post<WorkOrderContract>(`/approvals/${id}/reject`, { observacion });
  return response.data;
}

export async function authorizeWorkOrderDirectly(id: string): Promise<WorkOrderContract> {
  const response = await api.post<WorkOrderContract>(`/work-orders/${id}/authorize`);
  return response.data;
}
