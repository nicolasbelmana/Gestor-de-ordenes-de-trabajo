import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { Link, useParams } from "react-router-dom";
import { Plus, X } from "lucide-react";
import { ActionModal } from "../components/ui/ActionModal";
import { CalendarSyncStatus } from "../components/ui/CalendarSyncStatus";
import { WorkOrderScheduleFields, emptyWorkOrderSchedule, scheduleDraftError, type WorkOrderScheduleDraft } from "../components/ui/WorkOrderScheduleFields";
import {
  approveWorkOrder,
  authorizeWorkOrderDirectly,
  getAssignableUsers,
  getWorkOrder,
  rejectWorkOrder,
  updateWorkOrder,
  updateWorkOrderMaterials
} from "../api/workOrders";
import { addComment, getPhotoBlob, requestStateChange, toggleChecklist, updateChecklist, uploadPhoto } from "../api/detail";
import { useAuth } from "../context/AuthContext";
import type {
  InventoryItemContract,
  UserOptionContract,
  WorkOrderPriority,
  WorkOrderState
} from "../types/contracts";
import { compressImage } from "../utils/photoCompression";
import { calculateInclusiveDuration, formatScheduleDate, toDateInputValue } from "../utils/workOrderSchedule";

interface ChecklistDraft {
  _id?: string;
  orden: number;
  instruccion: string;
  completado: boolean;
}

interface PhotoAssetState {
  url?: string;
  error?: string;
  loading: boolean;
}

const emptyMaterial = (): InventoryItemContract => ({
  nombre: "",
  tipo: "MATERIAL",
  cantidad: 1,
  unidad: "u",
  condicion: "FALTANTE_COMPRAR",
  estadoCompra: "PENDIENTE_COMPRA"
});

function referenceId(reference: string | { _id: string } | undefined): string | undefined {
  return typeof reference === "string" ? reference : reference?._id;
}

function referenceName(reference: string | { _id: string; nombre: string } | undefined): string {
  return typeof reference === "object" && reference ? reference.nombre : "Sin asignar";
}

function errorText(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const data: unknown = error.response?.data;
    if (typeof data === "object" && data !== null && "message" in data) {
      return String(data.message);
    }
    if (error.response?.status === 401) return "Tu sesion vencio. Inicia sesion nuevamente.";
    if (error.response?.status === 403) return "No tienes permiso para consultar esta orden.";
    if (error.response?.status === 404) return "La orden no existe o fue eliminada.";
    return error.message;
  }
  return "Ocurrio un error inesperado.";
}

function nextState(state: WorkOrderState): "PROCESO" | "TERMINADA" {
  return state === "PREPARACION" ? "PROCESO" : "TERMINADA";
}

export function WorkOrderDetailPage(): JSX.Element {
  const { id } = useParams();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isManager = user?.rol === "JEFE" || user?.rol === "SUPERVISOR";
  const [comment, setComment] = useState("");
  const [requestNote, setRequestNote] = useState("");
  const [rejectNote, setRejectNote] = useState("");
  const [rejectDialogOpen, setRejectDialogOpen] = useState(false);
  const [directAuthorizeOpen, setDirectAuthorizeOpen] = useState(false);
  const [approveDialogOpen, setApproveDialogOpen] = useState(false);
  const [requestDialogOpen, setRequestDialogOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editSector, setEditSector] = useState("");
  const [editPriority, setEditPriority] = useState<WorkOrderPriority>("MEDIA");
  const [editDescription, setEditDescription] = useState("");
  const [editSupervisor, setEditSupervisor] = useState("");
  const [editTechnicians, setEditTechnicians] = useState<string[]>([]);
  const [editSchedule, setEditSchedule] = useState<WorkOrderScheduleDraft>(emptyWorkOrderSchedule);
  const [checklist, setChecklist] = useState<ChecklistDraft[]>([]);
  const [materials, setMaterials] = useState<InventoryItemContract[]>([]);
  const [category, setCategory] = useState<"ANTES" | "DESPUES">("ANTES");
  const [photoDescription, setPhotoDescription] = useState("");
  const [photoError, setPhotoError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [expandedPhoto, setExpandedPhoto] = useState<string | null>(null);
  const [photoAssets, setPhotoAssets] = useState<Record<string, PhotoAssetState>>({});
  const [actionError, setActionError] = useState("");

  const query = useQuery({
    queryKey: ["work-order", id],
    queryFn: () => getWorkOrder(id ?? ""),
    enabled: Boolean(id),
    retry: (failureCount, error) => {
      if (axios.isAxiosError(error) && [401, 403, 404].includes(error.response?.status ?? 0)) return false;
      return failureCount < 1;
    }
  });
  const usersQuery = useQuery({
    queryKey: ["assignable-users"],
    queryFn: getAssignableUsers,
    enabled: isManager,
    retry: false
  });

  useEffect(() => {
    let cancelled = false;
    const objectUrls: string[] = [];
    const photos = query.data?.fotos ?? [];
    const photosWithIds = photos.filter((photo): photo is typeof photo & { _id: string } => Boolean(photo._id));
    setPhotoAssets(Object.fromEntries(photosWithIds.map((photo) => [photo._id, { loading: true }])));

    void Promise.all(photosWithIds.map(async (photo) => {
      try {
        const blob = await getPhotoBlob(id ?? "", photo._id);
        const url = URL.createObjectURL(blob);
        if (cancelled) {
          URL.revokeObjectURL(url);
          return [photo._id, { loading: false, error: "La orden cambio durante la carga de la foto." }] as const;
        }
        objectUrls.push(url);
        return [photo._id, { loading: false, url }] as const;
      } catch (error) {
        return [photo._id, { loading: false, error: errorText(error) }] as const;
      }
    })).then((entries) => {
      if (!cancelled) setPhotoAssets(Object.fromEntries(entries));
    });

    return () => {
      cancelled = true;
      objectUrls.forEach(URL.revokeObjectURL);
    };
  }, [query.data?.fotos, id]);

  useEffect(() => {
    const order = query.data;
    if (!order) return;
    setEditTitle(order.titulo);
    setEditSector(order.equipoSector);
    setEditPriority(order.prioridad);
    setEditDescription(order.descripcion);
    setEditSupervisor(referenceId(order.supervisorResponsable) ?? "");
    setEditTechnicians(order.tecnicosAsignados.map((technician) => referenceId(technician) ?? "").filter(Boolean));
    setEditSchedule(order.fechaProgramadaInicio && order.fechaProgramadaFin
      ? {
          enabled: true,
          fechaProgramadaInicio: toDateInputValue(order.fechaProgramadaInicio),
          fechaProgramadaFin: toDateInputValue(order.fechaProgramadaFin),
          duracionDias: String(order.duracionDias ?? calculateInclusiveDuration(
            toDateInputValue(order.fechaProgramadaInicio),
            toDateInputValue(order.fechaProgramadaFin)
          ) ?? 1)
        }
      : emptyWorkOrderSchedule);
    setChecklist(order.checklist.map((step) => ({
      ...(step._id ? { _id: step._id } : {}),
      orden: step.orden,
      instruccion: step.instruccion,
      completado: step.completado
    })));
    setMaterials(order.materialesHerramientas);
  }, [query.data]);

  const refreshOrder = async (): Promise<void> => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["work-order", id] }),
      queryClient.invalidateQueries({ queryKey: ["work-orders"] }),
      queryClient.invalidateQueries({ queryKey: ["pending-approvals"] })
    ]);
  };
  const editMutation = useMutation({
    mutationFn: () => updateWorkOrder(id ?? "", {
      titulo: editTitle,
      equipoSector: editSector,
      prioridad: editPriority,
      descripcion: editDescription,
      ...(editSupervisor ? { supervisorResponsable: editSupervisor } : { supervisorResponsable: null }),
      tecnicosAsignados: editTechnicians,
      ...(editSchedule.enabled ? {
        fechaProgramadaInicio: editSchedule.fechaProgramadaInicio,
        fechaProgramadaFin: editSchedule.fechaProgramadaFin,
        duracionDias: Number(editSchedule.duracionDias)
      } : {
        fechaProgramadaInicio: null,
        fechaProgramadaFin: null,
        duracionDias: null
      })
    }),
    onSuccess: async () => {
      setEditOpen(false);
      setActionError("");
      await refreshOrder();
    },
    onError: (error) => setActionError(errorText(error))
  });
  const requestMutation = useMutation({
    mutationFn: () => requestStateChange(id ?? "", requestNote.trim() || undefined),
    onSuccess: async () => {
      setRequestDialogOpen(false);
      setRequestNote("");
      await refreshOrder();
    },
    onError: (error) => setActionError(errorText(error))
  });
  const approveMutation = useMutation({
    mutationFn: approveWorkOrder,
    onSuccess: async () => {
      setApproveDialogOpen(false);
      await refreshOrder();
    },
    onError: (error) => setActionError(errorText(error))
  });
  const directAuthorizeMutation = useMutation({
    mutationFn: authorizeWorkOrderDirectly,
    onSuccess: async () => {
      setDirectAuthorizeOpen(false);
      await refreshOrder();
    },
    onError: (error) => setActionError(errorText(error))
  });
  const rejectMutation = useMutation({
    mutationFn: ({ orderId, observation }: { orderId: string; observation: string }) => rejectWorkOrder(orderId, observation),
    onSuccess: async () => {
      setRejectDialogOpen(false);
      setRejectNote("");
      await refreshOrder();
    },
    onError: (error) => setActionError(errorText(error))
  });
  const checklistMutation = useMutation({
    mutationFn: ({ stepId, completed }: { stepId: string; completed: boolean }) =>
      toggleChecklist(id ?? "", stepId, completed),
    onSuccess: refreshOrder,
    onError: (error) => setActionError(errorText(error))
  });
  const saveChecklistMutation = useMutation({
    mutationFn: () => updateChecklist(id ?? "", checklist.map((step, index) => ({
      ...("_id" in step && step._id ? { _id: step._id } : {}),
      orden: index + 1,
      instruccion: step.instruccion.trim(),
      completado: step.completado
    }))),
    onSuccess: refreshOrder,
    onError: (error) => setActionError(errorText(error))
  });
  const materialsMutation = useMutation({
    mutationFn: () => updateWorkOrderMaterials(id ?? "", materials.filter((item) => item.nombre.trim() && item.unidad.trim())),
    onSuccess: refreshOrder,
    onError: (error) => setActionError(errorText(error))
  });
  const commentMutation = useMutation({
    mutationFn: () => addComment(id ?? "", comment),
    onSuccess: async () => {
      setComment("");
      await refreshOrder();
    },
    onError: (error) => setActionError(errorText(error))
  });

  async function handlePhoto(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.target.files?.[0];
    if (!file || !id) return;
    setPhotoError("");
    setUploading(true);
    try {
      const compressed = await compressImage(file);
      await uploadPhoto(id, compressed, category, photoDescription.trim() || undefined);
      setPhotoDescription("");
      await refreshOrder();
    } catch (error) {
      setPhotoError(errorText(error));
    } finally {
      setUploading(false);
      event.target.value = "";
    }
  }

  function submitComment(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    commentMutation.mutate();
  }

  function startEditing(): void {
    setActionError("");
    setEditOpen(true);
  }

  function saveEdit(): void {
    const invalidSchedule = scheduleDraftError(editSchedule);
    if (invalidSchedule) {
      setActionError(invalidSchedule);
      return;
    }
    editMutation.mutate();
  }

  function handleDirectAuthorization(): void {
    setDirectAuthorizeOpen(true);
  }

  function addChecklistStep(): void {
    setChecklist((current) => [...current, {
      orden: current.length + 1,
      instruccion: "",
      completado: false
    }]);
  }

  function updateMaterial(index: number, patch: Partial<InventoryItemContract>): void {
    setMaterials((current) => current.map((item, itemIndex) => {
      if (itemIndex !== index) return item;
      const updated = { ...item, ...patch };
      if (patch.condicion === "FALTANTE_COMPRAR") updated.estadoCompra = "PENDIENTE_COMPRA";
      if (patch.condicion === "DISPONIBLE_USAR") updated.estadoCompra = "NO_APLICA";
      return updated;
    }));
  }

  if (query.isLoading) return <section className="rounded-xl bg-white p-6">Cargando orden...</section>;
  if (query.isError || !query.data) {
    const status = axios.isAxiosError(query.error) ? query.error.response?.status : undefined;
    return (
      <section role="alert" className="rounded-xl bg-red-50 p-5 text-red-900">
        <h1 className="font-bold">{status === 404 ? "Orden no encontrada" : status === 403 ? "Acceso denegado" : "No se pudo cargar la orden"}</h1>
        <p className="mt-2 text-sm">{errorText(query.error)}</p>
        <Link to="/orders" className="mt-4 inline-flex min-h-11 items-center rounded-lg bg-slate-900 px-4 font-semibold text-white">Volver a Ordenes</Link>
      </section>
    );
  }

  const order = query.data;
  const isAssignedTechnician = user?.rol === "TECNICO" && order.tecnicosAsignados.some(
    (technician) => referenceId(technician) === user.id
  );
  const canRequest = (isAssignedTechnician || user?.rol === "SUPERVISOR")
    && order.estado !== "TERMINADA"
    && !order.solicitudCambio?.activa;
  const canManage = user?.rol === "JEFE" || user?.rol === "SUPERVISOR";
  const canMarkChecklist = canManage || isAssignedTechnician;
  const canManageMaterials = canManage;
  const canReportMissing = isAssignedTechnician;
  const supervisors = (usersQuery.data ?? []).filter((option: UserOptionContract) => option.rol === "SUPERVISOR");
  const technicians = (usersQuery.data ?? []).filter((option: UserOptionContract) => option.rol === "TECNICO");
  const beforePhotos = (order.fotos ?? []).filter((photo) => photo.categoria === "ANTES");
  const afterPhotos = (order.fotos ?? []).filter((photo) => photo.categoria === "DESPUES");
  const pendingPurchaseCount = order.materialesHerramientas.filter(
    (item) => item.condicion === "FALTANTE_COMPRAR" && item.estadoCompra === "PENDIENTE_COMPRA"
  ).length;
  const incompleteChecklistCount = order.checklist.filter((step) => !step.completado).length;
  const missingFinalEvidence = afterPhotos.length === 0;
  const isFinishing = nextState(order.estado) === "TERMINADA";
  const completionNotice = isFinishing && (incompleteChecklistCount > 0 || missingFinalEvidence);

  return (
    <article className="print-shell space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3 rounded-xl bg-white p-5">
        <div>
          <p className="text-sm font-bold text-slate-500">{order.codigo}</p>
          <h1 className="mt-1 text-2xl font-bold">{order.titulo}</h1>
          <p className="mt-1 text-slate-600">{order.equipoSector} · {order.estado} · {order.prioridad}</p>
          <p className="mt-2 text-sm text-slate-600">Supervisor: {referenceName(order.supervisorResponsable)}</p>
          <p className="text-sm text-slate-600">Tecnicos: {order.tecnicosAsignados.map(referenceName).join(", ") || "Sin asignar"}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canManage && <button onClick={startEditing} className="min-h-11 rounded-lg bg-slate-900 px-4 font-semibold text-white">Editar orden</button>}
          <button onClick={() => window.print()} className="min-h-11 rounded-lg border px-4 no-print">Imprimir / PDF</button>
        </div>
      </header>

      {actionError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{actionError}</p>}

      {user?.rol === "JEFE" && order.solicitudCambio?.activa && (
        <section className="rounded-xl border-2 border-amber-400 bg-amber-50 p-4">
          <h2 className="font-bold">Solicitud pendiente de aprobacion</h2>
          <p className="mt-1 text-sm">Pase solicitado a {order.solicitudCambio.estadoDestino}{order.solicitudCambio.notaSolicitante ? `: ${order.solicitudCambio.notaSolicitante}` : ""}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button onClick={() => setApproveDialogOpen(true)} disabled={approveMutation.isPending}
              className="min-h-11 rounded-lg bg-emerald-700 px-4 font-bold text-white disabled:opacity-60">
              Aprobar
            </button>
            <button onClick={() => { setRejectNote(""); setRejectDialogOpen(true); }}
              className="min-h-11 rounded-lg bg-red-700 px-4 font-bold text-white">Rechazar</button>
          </div>
        </section>
      )}

      {user?.rol === "JEFE" && !order.solicitudCambio?.activa && order.estado !== "TERMINADA" && (
        <section className="rounded-xl bg-slate-900 p-4 text-white">
          <p>Autorizar avance directo a <strong>{nextState(order.estado)}</strong>.</p>
          {order.materialesHerramientas.some((item) => item.condicion === "FALTANTE_COMPRAR" && item.estadoCompra === "PENDIENTE_COMPRA")
            && <p className="mt-2 rounded-lg bg-amber-200 p-2 text-sm font-bold text-amber-950">Hay materiales pendientes de compra; se solicitara confirmacion antes de autorizar.</p>}
          <button onClick={handleDirectAuthorization} disabled={directAuthorizeMutation.isPending}
            className="mt-3 min-h-11 rounded-lg bg-amber-400 px-4 font-bold text-slate-950">
            {directAuthorizeMutation.isPending ? "Autorizando..." : `Autorizar pase a ${nextState(order.estado)}`}
          </button>
        </section>
      )}

      {canRequest && (
        <section className="rounded-xl bg-amber-50 p-4 no-print">
          <p className="text-sm">Solicita al JEFE el pase a <strong>{nextState(order.estado)}</strong>.</p>
          <button onClick={() => setRequestDialogOpen(true)} disabled={requestMutation.isPending}
            className="mt-3 min-h-11 rounded-lg bg-amber-400 px-4 font-bold disabled:opacity-60">
            Solicitar pase a {nextState(order.estado)}
          </button>
        </section>
      )}

      {order.solicitudCambio?.activa && user?.rol !== "JEFE" && (
        <p className="rounded-lg bg-amber-100 p-3 text-sm font-bold text-amber-900 no-print">Pendiente de aprobacion del JEFE</p>
      )}

      <section className="rounded-xl bg-white p-5">
        <h2 className="font-bold">Descripcion tecnica</h2>
        <p className="mt-2 whitespace-pre-wrap text-slate-700">{order.descripcion}</p>
      </section>

      <section className="grid gap-2 rounded-xl bg-white p-5">
        <h2 className="font-bold">Programación</h2>
        {order.fechaProgramadaInicio && order.fechaProgramadaFin ? (
          <p className="text-sm text-slate-700">
            Inicio: {formatScheduleDate(order.fechaProgramadaInicio)} · Fin inclusive: {formatScheduleDate(order.fechaProgramadaFin)} · {order.duracionDias ?? 1} {order.duracionDias === 1 ? "día" : "días"}
          </p>
        ) : <p className="text-sm text-slate-600">Sin fecha programada.</p>}
        <CalendarSyncStatus status={order.googleCalendarSyncEstado} error={order.googleCalendarError} />
      </section>

      <section className="rounded-xl bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold">Checklist</h2>
          {canManage && <button onClick={addChecklistStep} className="flex min-h-11 items-center gap-1 rounded-lg border px-3 no-print"><Plus size={17} /> Agregar paso</button>}
        </div>
        {checklist.length === 0 ? <p className="mt-3 text-sm text-slate-500">Sin pasos definidos.</p> : (
          <div className="mt-3 space-y-2">
            {checklist.map((step, index) => (
              <div key={step._id ?? `new-${index}`} className="flex min-h-12 items-center gap-3 rounded-lg border p-3">
                <input type="checkbox" checked={step.completado}
                  disabled={!canMarkChecklist || order.estado !== "PROCESO" || checklistMutation.isPending}
                  onChange={(event) => step._id && checklistMutation.mutate({ stepId: step._id, completed: event.target.checked })}
                  className="h-5 w-5" aria-label={`Completar paso ${index + 1}`} />
                {canManage ? (
                  <input value={step.instruccion} onChange={(event) => setChecklist((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, instruccion: event.target.value } : item))}
                    className="min-h-10 flex-1 rounded border px-2" aria-label={`Instruccion del paso ${index + 1}`} />
                ) : <span className="flex-1">{index + 1}. {step.instruccion}</span>}
                {canManage && <button onClick={() => setChecklist((current) => current.filter((_item, itemIndex) => itemIndex !== index))}
                  className="flex min-h-10 min-w-10 items-center justify-center rounded border" aria-label="Eliminar paso"><X size={17} /></button>}
              </div>
            ))}
          </div>
        )}
        {canManage && <button onClick={() => saveChecklistMutation.mutate()} disabled={saveChecklistMutation.isPending}
          className="mt-3 min-h-11 rounded-lg border px-4 font-semibold no-print">{saveChecklistMutation.isPending ? "Guardando..." : "Guardar checklist"}</button>}
      </section>

      <section className="rounded-xl bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold">Materiales y herramientas</h2>
          {(canManageMaterials || canReportMissing) && <button onClick={() => setMaterials((current) => [...current, emptyMaterial()])}
            className="flex min-h-11 items-center gap-1 rounded-lg border px-3 no-print"><Plus size={17} /> Agregar item</button>}
        </div>
        {materials.length === 0 ? <p className="mt-3 text-sm text-slate-500">No hay items cargados.</p> : (
          <div className="mt-3 space-y-2">
            {materials.map((item, index) => {
              const isExisting = Boolean(item._id);
              const canEditThis = canManageMaterials || (canReportMissing && !isExisting);
              return (
                <div key={item._id ?? `new-material-${index}`} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-2">
                  <label className="grid gap-1 text-xs">Nombre
                    <input value={item.nombre} disabled={!canEditThis} onChange={(event) => updateMaterial(index, { nombre: event.target.value })} className="min-h-11 rounded border px-3 text-sm" />
                  </label>
                  <label className="grid gap-1 text-xs">Tipo
                    <select value={item.tipo} disabled={!canEditThis} onChange={(event) => updateMaterial(index, { tipo: event.target.value as InventoryItemContract["tipo"] })} className="min-h-11 rounded border px-3 text-sm">
                      <option value="MATERIAL">Material</option><option value="HERRAMIENTA">Herramienta</option>
                    </select>
                  </label>
                  <label className="grid gap-1 text-xs">Cantidad / unidad
                    <div className="flex gap-2">
                      <input type="number" min="0" step="any" value={item.cantidad} disabled={!canEditThis} onChange={(event) => updateMaterial(index, { cantidad: Number(event.target.value) })} className="min-h-11 w-24 rounded border px-2 text-sm" />
                      <input value={item.unidad} disabled={!canEditThis} onChange={(event) => updateMaterial(index, { unidad: event.target.value })} className="min-h-11 flex-1 rounded border px-3 text-sm" />
                    </div>
                  </label>
                  <label className="grid gap-1 text-xs">Condicion
                    <select value={item.condicion} disabled={!canEditThis} onChange={(event) => updateMaterial(index, { condicion: event.target.value as InventoryItemContract["condicion"] })} className="min-h-11 rounded border px-3 text-sm">
                      <option value="DISPONIBLE_USAR">Disponible</option><option value="FALTANTE_COMPRAR">Faltante por comprar</option>
                    </select>
                  </label>
                  <div className="flex items-center justify-between gap-2 sm:col-span-2">
                    <span className="text-sm">{item.estadoCompra === "PENDIENTE_COMPRA" ? "Pendiente de compra" : item.estadoCompra === "COMPRADO" ? "Comprado" : "Disponible"}</span>
                    {canManageMaterials && item.estadoCompra === "PENDIENTE_COMPRA" && (
                      <button onClick={() => updateMaterial(index, { estadoCompra: "COMPRADO" })} className="min-h-10 rounded-lg bg-emerald-100 px-3 text-sm font-semibold">Marcar comprado</button>
                    )}
                    {(canManageMaterials || canReportMissing) && <button onClick={() => setMaterials((current) => current.filter((_entry, entryIndex) => entryIndex !== index))}
                      disabled={!canManageMaterials && isExisting} className="min-h-10 rounded-lg border px-3 text-sm disabled:opacity-40">Quitar</button>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        {(canManageMaterials || canReportMissing) && <button onClick={() => materialsMutation.mutate()} disabled={materialsMutation.isPending}
          className="mt-3 min-h-11 rounded-lg border px-4 font-semibold no-print">{materialsMutation.isPending ? "Guardando..." : canReportMissing && !canManage ? "Guardar faltantes" : "Guardar materiales"}</button>}
      </section>

      <section className="rounded-xl bg-white p-5">
        <h2 className="font-bold">Evidencia fotografica</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-3 no-print">
          <label className="grid gap-1 text-xs">Categoria
            <select value={category} onChange={(event) => setCategory(event.target.value as "ANTES" | "DESPUES")} className="min-h-11 rounded-lg border px-3 text-sm">
              <option value="ANTES">Antes</option><option value="DESPUES">Despues</option>
            </select>
          </label>
          <label className="grid gap-1 text-xs">Descripcion
            <input value={photoDescription} onChange={(event) => setPhotoDescription(event.target.value)} className="min-h-11 rounded-lg border px-3 text-sm" />
          </label>
          <label className="grid gap-1 text-xs">Subir foto
            <input type="file" accept="image/*" capture="environment" onChange={handlePhoto} disabled={uploading}
              className="min-h-11 rounded-lg border px-2 py-2 text-sm" />
          </label>
          {uploading && <p className="text-sm">Comprimiendo y subiendo...</p>}
          {photoError && <p role="alert" className="text-sm text-red-700">{photoError}</p>}
        </div>
        {([["ANTES", beforePhotos], ["DESPUES", afterPhotos]] as const).map(([photoCategory, photos]) => (
          <div key={photoCategory} className="mt-4">
            <h3 className="text-sm font-bold">{photoCategory === "ANTES" ? "Antes / Diagnostico" : "Despues / Trabajo realizado"}</h3>
            {photos.length === 0 ? <p className="mt-2 text-sm text-slate-500">Sin fotos.</p> : (
              <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {photos.map((photo) => {
                  const photoAsset = photo._id ? photoAssets[photo._id] : undefined;
                  return (
                    <button
                      key={photo._id ?? photo.url}
                      disabled={!photoAsset?.url}
                      onClick={() => {
                        if (photoAsset?.url) setExpandedPhoto(photoAsset.url);
                      }}
                      className="overflow-hidden rounded-lg border text-left disabled:cursor-default"
                    >
                      {photoAsset?.url
                        ? <img src={photoAsset.url} alt={photo.descripcion ?? photo.categoria} className="h-44 w-full object-cover" />
                        : <span className="flex h-44 items-center justify-center bg-slate-50 p-3 text-center text-sm text-slate-600">
                            {photoAsset?.error
                              ? `No se pudo cargar la foto: ${photoAsset.error}`
                              : photo._id ? "Cargando foto..." : "Foto no disponible"}
                          </span>}
                      <span className="block p-2 text-sm">{photo.descripcion || photo.categoria}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ))}
      </section>

      <section className="rounded-xl bg-white p-5">
        <h2 className="font-bold">Bitacora</h2>
        {(order.comentarios?.length ?? 0) === 0 ? <p className="mt-3 text-sm text-slate-500">Sin comentarios.</p> : (
          <div className="mt-3 space-y-2">{order.comentarios?.map((entry) => (
            <p key={entry._id ?? `${entry.fecha}-${entry.mensaje}`} className="rounded-lg bg-slate-50 p-3 text-sm">{entry.mensaje}</p>
          ))}</div>
        )}
        <form onSubmit={submitComment} className="mt-3 flex gap-2 no-print">
          <input value={comment} onChange={(event) => setComment(event.target.value)} required placeholder="Agregar comentario"
            className="min-h-11 flex-1 rounded-lg border px-3" />
          <button disabled={commentMutation.isPending} className="min-h-11 rounded-lg bg-slate-900 px-4 text-white">Enviar</button>
        </form>
      </section>

      {editOpen && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-slate-950/50 p-2 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="edit-order-title">
          <section className="max-h-[95vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-white p-5">
            <div className="flex items-center justify-between">
              <h2 id="edit-order-title" className="text-lg font-bold">Editar orden</h2>
              <button onClick={() => setEditOpen(false)} aria-label="Cerrar edicion" className="flex min-h-11 min-w-11 items-center justify-center rounded border"><X /></button>
            </div>
            {usersQuery.isLoading ? <p className="py-5">Cargando usuarios...</p> : usersQuery.isError ? (
              <p role="alert" className="mt-3 text-red-700">No se pudieron cargar las asignaciones.</p>
            ) : (
              <div className="mt-4 grid gap-3">
                <label className="grid gap-1 text-sm">Titulo<input value={editTitle} onChange={(event) => setEditTitle(event.target.value)} className="min-h-11 rounded border px-3" /></label>
                <label className="grid gap-1 text-sm">Equipo o sector<input value={editSector} onChange={(event) => setEditSector(event.target.value)} className="min-h-11 rounded border px-3" /></label>
                <label className="grid gap-1 text-sm">Prioridad
                  <select value={editPriority} onChange={(event) => setEditPriority(event.target.value as WorkOrderPriority)} className="min-h-11 rounded border px-3">
                    <option value="BAJA">Baja</option><option value="MEDIA">Media</option><option value="ALTA">Alta</option><option value="URGENTE">Urgente</option>
                  </select>
                </label>
                <label className="grid gap-1 text-sm">Descripcion<textarea rows={4} value={editDescription} onChange={(event) => setEditDescription(event.target.value)} className="rounded border px-3 py-2" /></label>
                <WorkOrderScheduleFields value={editSchedule} onChange={setEditSchedule} />
                <label className="grid gap-1 text-sm">Supervisor responsable
                  <select value={editSupervisor} onChange={(event) => setEditSupervisor(event.target.value)}
                    className="min-h-11 rounded border px-3">
                    <option value="">Sin asignar</option>
                    {supervisors.map((option) => <option key={option._id} value={option._id}>{option.nombre}</option>)}
                  </select>
                </label>
                <fieldset className="grid gap-2">
                  <legend className="text-sm">Tecnicos asignados</legend>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {technicians.map((option) => (
                      <label key={option._id} className="flex min-h-11 items-center gap-3 rounded-lg border border-slate-300 bg-white px-3">
                        <input type="checkbox" checked={editTechnicians.includes(option._id)}
                          onChange={(event) => setEditTechnicians((current) => event.target.checked
                            ? [...current, option._id]
                            : current.filter((technicianId) => technicianId !== option._id))}
                          className="h-5 w-5" />
                        <span>{option.nombre}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                {actionError && <p role="alert" className="text-sm text-red-700">{actionError}</p>}
                <div className="flex justify-end gap-2">
                  <button onClick={() => setEditOpen(false)} className="min-h-11 rounded-lg border px-4">Cancelar</button>
                  <button onClick={saveEdit} disabled={editMutation.isPending} className="min-h-11 rounded-lg bg-amber-400 px-4 font-bold">
                    {editMutation.isPending ? "Guardando..." : "Guardar cambios"}
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      <ActionModal
        open={rejectDialogOpen}
        title="Motivo del rechazo"
        description={`Indica por que se rechaza la solicitud de ${order.codigo}.`}
        confirmLabel="Confirmar rechazo"
        destructive
        canConfirm={rejectNote.trim().length >= 3}
        isLoading={rejectMutation.isPending}
        onClose={() => setRejectDialogOpen(false)}
        onConfirm={() => rejectMutation.mutate({ orderId: order._id, observation: rejectNote.trim() })}
      >
        <label className="grid gap-2 text-sm font-medium" htmlFor="reject-observation">Observacion obligatoria
          <textarea id="reject-observation" required minLength={3} value={rejectNote}
            onChange={(event) => setRejectNote(event.target.value)}
            className="min-h-28 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900" />
        </label>
        {rejectMutation.isError && <p role="alert" className="mt-3 text-sm text-red-700">{errorText(rejectMutation.error)}</p>}
      </ActionModal>

      <ActionModal
        open={directAuthorizeOpen}
        title={`Autorizar pase de ${order.codigo}`}
        description={`Se avanzara de ${order.estado} a ${nextState(order.estado)}.`}
        confirmLabel={`Autorizar ${nextState(order.estado)}`}
        isLoading={directAuthorizeMutation.isPending}
        onClose={() => setDirectAuthorizeOpen(false)}
        onConfirm={() => directAuthorizeMutation.mutate(order._id)}
      >
        {directAuthorizeMutation.isError && <p role="alert" className="mb-3 text-sm text-red-700">{errorText(directAuthorizeMutation.error)}</p>}
        {nextState(order.estado) === "PROCESO" && pendingPurchaseCount > 0 && (
          <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm font-semibold text-amber-900">
            Hay {pendingPurchaseCount} {pendingPurchaseCount === 1 ? "item pendiente" : "items pendientes"} de compra. Puedes autorizar el avance igualmente.
          </p>
        )}
        {completionNotice && (
          <p className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
            {incompleteChecklistCount > 0 && `${incompleteChecklistCount} paso(s) del checklist siguen incompletos.`}
            {incompleteChecklistCount > 0 && missingFinalEvidence && " "}
            {missingFinalEvidence && "No hay fotos de evidencia DESPUES."}
            {" "}Esta advertencia no bloquea la autorizacion.
          </p>
        )}
      </ActionModal>

      <ActionModal
        open={approveDialogOpen}
        title={`Aprobar solicitud de ${order.codigo}`}
        description={`La orden avanzara de ${order.estado} a ${order.solicitudCambio?.estadoDestino ?? nextState(order.estado)}.`}
        confirmLabel={`Aprobar ${order.solicitudCambio?.estadoDestino ?? nextState(order.estado)}`}
        isLoading={approveMutation.isPending}
        onClose={() => setApproveDialogOpen(false)}
        onConfirm={() => approveMutation.mutate(order._id)}
      >
        {approveMutation.isError && <p role="alert" className="mb-3 text-sm text-red-700">{errorText(approveMutation.error)}</p>}
        {order.solicitudCambio?.estadoDestino === "PROCESO" && pendingPurchaseCount > 0 && (
          <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm font-semibold text-amber-900">
            Hay {pendingPurchaseCount} {pendingPurchaseCount === 1 ? "item pendiente" : "items pendientes"} de compra. La aprobacion puede continuar.
          </p>
        )}
        {order.solicitudCambio?.estadoDestino === "TERMINADA" && completionNotice && (
          <p className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
            {incompleteChecklistCount > 0 && `${incompleteChecklistCount} paso(s) del checklist siguen incompletos.`}
            {incompleteChecklistCount > 0 && missingFinalEvidence && " "}
            {missingFinalEvidence && "No hay fotos de evidencia DESPUES."}
            {" "}Esta advertencia no bloquea la aprobacion.
          </p>
        )}
      </ActionModal>

      <ActionModal
        open={requestDialogOpen}
        title={`Solicitar pase de ${order.codigo}`}
        description={`Se solicitara al JEFE avanzar de ${order.estado} a ${nextState(order.estado)}.`}
        confirmLabel="Enviar solicitud"
        isLoading={requestMutation.isPending}
        onClose={() => setRequestDialogOpen(false)}
        onConfirm={() => requestMutation.mutate()}
      >
        <label className="grid gap-2 text-sm font-medium" htmlFor="state-request-note">Nota opcional para el JEFE
          <textarea id="state-request-note" value={requestNote} onChange={(event) => setRequestNote(event.target.value)}
            rows={3} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900" />
        </label>
        {completionNotice && (
          <p className="mt-3 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
            {incompleteChecklistCount > 0 && `${incompleteChecklistCount} paso(s) del checklist siguen incompletos.`}
            {incompleteChecklistCount > 0 && missingFinalEvidence && " "}
            {missingFinalEvidence && "No hay fotos de evidencia DESPUES."}
            {" "}El JEFE recibira la solicitud y podra resolverla.
          </p>
        )}
        {requestMutation.isError && <p role="alert" className="mt-3 text-sm text-red-700">{errorText(requestMutation.error)}</p>}
      </ActionModal>

      {expandedPhoto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-3" role="dialog" aria-modal="true" onClick={() => setExpandedPhoto(null)}>
          <button aria-label="Cerrar foto ampliada" onClick={() => setExpandedPhoto(null)} className="absolute right-3 top-3 flex min-h-11 min-w-11 items-center justify-center rounded-full bg-white"><X /></button>
          <img src={expandedPhoto} alt="Evidencia ampliada" className="max-h-[90vh] max-w-full object-contain" />
        </div>
      )}

      <style>{`@media print { body { background:white !important; } .no-print { display:none !important; } .print-shell { max-width:none; } .print-shell section, .print-shell header { break-inside: avoid; box-shadow:none; } }`}</style>
    </article>
  );
}
