import { api } from "./client";
import type { WorkOrderContract } from "../types/contracts";

export async function requestStateChange(id: string, note?: string): Promise<WorkOrderContract> {
  const body = note ? { notaSolicitante: note } : {};
  const response = await api.post<WorkOrderContract>(`/work-orders/${id}/state-requests`, body);
  return response.data;
}

export async function toggleChecklist(id: string, stepId: string, completado: boolean): Promise<WorkOrderContract> {
  const response = await api.patch<WorkOrderContract>(`/work-orders/${id}/checklist/${stepId}`, { completado });
  return response.data;
}

export async function updateChecklist(
  id: string,
  checklist: Array<{ _id?: string; orden: number; instruccion: string; completado?: boolean }>
): Promise<WorkOrderContract> {
  const response = await api.patch<WorkOrderContract>(`/work-orders/${id}`, { checklist });
  return response.data;
}

export async function addComment(id: string, mensaje: string): Promise<void> {
  await api.post(`/work-orders/${id}/comments`, { mensaje });
}

export async function uploadPhoto(id: string, file: Blob, categoria: "ANTES" | "DESPUES", descripcion?: string): Promise<void> {
  const form = new FormData();
  form.append("photo", file, `photo.${file.type === "image/png" ? "png" : "webp"}`);
  form.append("categoria", categoria);
  if (descripcion) form.append("descripcion", descripcion);
  await api.post(`/work-orders/${id}/photos`, form, {
    headers: { "Content-Type": "multipart/form-data" }
  });
}

export async function getPhotoBlob(workOrderId: string, photoId: string): Promise<Blob> {
  const response = await api.get<Blob>(`/work-orders/${workOrderId}/photos/${photoId}`, {
    responseType: "blob"
  });
  return response.data;
}

export interface NotificationContract {
  _id: string;
  usuarioDestino: string;
  tipo: string;
  titulo: string;
  mensaje: string;
  leida: boolean;
  workOrderId?: string;
  createdAt: string;
}

export async function listNotifications(): Promise<{ items: NotificationContract[]; unreadCount: number }> {
  const response = await api.get<{ items: NotificationContract[]; unreadCount: number }>("/notifications");
  return response.data;
}

export async function markNotificationRead(id: string): Promise<void> {
  await api.patch(`/notifications/${id}/read`);
}

export async function markAllNotificationsRead(): Promise<void> {
  await api.patch("/notifications/read-all");
}
