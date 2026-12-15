import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { Plus, X } from "lucide-react";
import { createWorkOrder, getAssignableUsers } from "../api/workOrders";
import { uploadPhoto } from "../api/detail";
import { WorkOrderScheduleFields, emptyWorkOrderSchedule, scheduleDraftError, type WorkOrderScheduleDraft } from "../components/ui/WorkOrderScheduleFields";
import { useAuth } from "../context/AuthContext";
import type {
  CreateWorkOrderContract,
  InventoryItemContract,
  UserOptionContract,
  WorkOrderContract,
  WorkOrderPriority
} from "../types/contracts";
import { compressImage } from "../utils/photoCompression";

interface ChecklistDraft {
  key: number;
  instruccion: string;
}

interface ImageDraft {
  file: File;
  previewUrl: string;
}

const emptyMaterial = (): InventoryItemContract => ({
  nombre: "",
  tipo: "MATERIAL",
  cantidad: 1,
  unidad: "u",
  condicion: "DISPONIBLE_USAR",
  estadoCompra: "NO_APLICA"
});

export function CreateWorkOrderPage(): JSX.Element {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const isManager = user?.rol === "JEFE" || user?.rol === "SUPERVISOR";
  const [titulo, setTitulo] = useState("");
  const [equipoSector, setEquipoSector] = useState("");
  const [prioridad, setPrioridad] = useState<WorkOrderPriority>("MEDIA");
  const [descripcion, setDescripcion] = useState("");
  const [supervisorId, setSupervisorId] = useState("");
  const [technicianIds, setTechnicianIds] = useState<string[]>([]);
  const [checklist, setChecklist] = useState<ChecklistDraft[]>([]);
  const [materials, setMaterials] = useState<InventoryItemContract[]>([]);
  const [schedule, setSchedule] = useState<WorkOrderScheduleDraft>(emptyWorkOrderSchedule);
  const [images, setImages] = useState<ImageDraft[]>([]);
  const [createdOrder, setCreatedOrder] = useState<WorkOrderContract | null>(null);
  const [error, setError] = useState("");
  const [photoError, setPhotoError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadedImages, setUploadedImages] = useState<number[]>([]);
  const [nextKey, setNextKey] = useState(1);
  const imageUrls = useRef(new Set<string>());

  const usersQuery = useQuery({
    queryKey: ["assignable-users"],
    queryFn: getAssignableUsers,
    enabled: isManager,
    retry: false
  });

  useEffect(() => {
    if (user?.rol === "SUPERVISOR") setSupervisorId(user.id);
  }, [user]);

  useEffect(() => () => {
    imageUrls.current.forEach((url) => URL.revokeObjectURL(url));
    imageUrls.current.clear();
  }, []);

  const mutation = useMutation({
    mutationFn: (input: CreateWorkOrderContract) => createWorkOrder(input),
    onSuccess: async (created) => {
      setCreatedOrder(created);
      setError("");
      await queryClient.invalidateQueries({ queryKey: ["work-orders"] });
      if (images.length > 0) await uploadInitialImages(created._id, images);
    },
    onError: () => setError("No se pudo crear la orden. Revisa los datos e intenta nuevamente.")
  });

  async function uploadInitialImages(orderId: string, selectedImages: ImageDraft[]): Promise<void> {
    setUploading(true);
    setPhotoError("");
    try {
      for (const [index, image] of selectedImages.entries()) {
        if (uploadedImages.includes(index)) continue;
        const compressed = await compressImage(image.file);
        await uploadPhoto(orderId, compressed, "ANTES", "Diagnostico inicial");
        setUploadedImages((current) => [...current, index]);
      }
      await queryClient.invalidateQueries({ queryKey: ["work-order", orderId] });
    } catch {
      setPhotoError("La OT ya fue creada, pero fallo una o mas fotos. Pulsa reintentar para continuar la carga.");
    } finally {
      setUploading(false);
    }
  }

  function addChecklistStep(): void {
    setChecklist((current) => [...current, { key: nextKey, instruccion: "" }]);
    setNextKey((current) => current + 1);
  }

  function addMaterial(): void {
    setMaterials((current) => [...current, emptyMaterial()]);
  }

  function handleImages(event: ChangeEvent<HTMLInputElement>): void {
    const files = Array.from(event.target.files ?? []).filter((file) => file.type.startsWith("image/"));
    const newImages = files.map((file) => {
      const previewUrl = URL.createObjectURL(file);
      imageUrls.current.add(previewUrl);
      return { file, previewUrl };
    });
    setImages((current) => [
      ...current,
      ...newImages
    ]);
    setPhotoError("");
    event.target.value = "";
  }

  function removeImage(index: number): void {
    setImages((current) => {
      const image = current[index];
      if (image) {
        URL.revokeObjectURL(image.previewUrl);
        imageUrls.current.delete(image.previewUrl);
      }
      return current.filter((_entry, imageIndex) => imageIndex !== index);
    });
    setUploadedImages((current) => current.filter((uploadedIndex) => uploadedIndex !== index).map((uploadedIndex) => uploadedIndex > index ? uploadedIndex - 1 : uploadedIndex));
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

  function clearMaterialCost(index: number): void {
    setMaterials((current) => current.map((item, itemIndex) => {
      if (itemIndex !== index) return item;
      const withoutCost = { ...item };
      delete withoutCost.costoEstimado;
      return withoutCost;
    }));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setError("");
    setPhotoError("");
    if (usersQuery.isError && isManager) {
      setError("No se pudieron cargar los usuarios para las asignaciones.");
      return;
    }
    const invalidSchedule = scheduleDraftError(schedule);
    if (invalidSchedule) {
      setError(invalidSchedule);
      return;
    }

    const cleanMaterials = materials
      .filter((item) => item.nombre.trim().length > 0 && item.unidad.trim().length > 0)
      .map((item) => ({
        ...item,
        nombre: item.nombre.trim(),
        unidad: item.unidad.trim(),
        ...(item.costoEstimado === undefined ? {} : { costoEstimado: Number(item.costoEstimado) })
      }));
    const input: CreateWorkOrderContract = {
      titulo,
      equipoSector,
      prioridad,
      descripcion,
      ...(schedule.enabled ? {
        fechaProgramadaInicio: schedule.fechaProgramadaInicio,
        fechaProgramadaFin: schedule.fechaProgramadaFin,
        duracionDias: Number(schedule.duracionDias)
      } : {}),
      ...(isManager && supervisorId ? { supervisorResponsable: supervisorId } : {}),
      tecnicosAsignados: isManager ? technicianIds : [],
      checklist: checklist
        .map((item, index) => ({ orden: index + 1, instruccion: item.instruccion.trim(), completado: false }))
        .filter((item) => item.instruccion.length > 0),
      materialesHerramientas: cleanMaterials
    };
    mutation.mutate(input);
  }

  const supervisors = (usersQuery.data ?? []).filter((option: UserOptionContract) => option.rol === "SUPERVISOR");
  const technicians = (usersQuery.data ?? []).filter((option: UserOptionContract) => option.rol === "TECNICO");

  return (
    <section className="mx-auto mt-3 max-w-3xl rounded-xl bg-white p-5 pt-7 shadow-sm sm:mt-4 sm:p-6 sm:pt-8">
      <header className="mb-5">
        <h1 className="text-xl font-bold">{user?.rol === "TECNICO" ? "Reportar falla" : "Nueva Orden de Trabajo"}</h1>
        <p className="mt-1 text-sm text-slate-600">Completa la tarea, recursos y evidencia inicial.</p>
      </header>

      {createdOrder && (
        <section className="mb-5 rounded-xl border border-emerald-300 bg-emerald-50 p-4">
          <p className="font-bold text-emerald-900">Orden {createdOrder.codigo} creada.</p>
          {uploading && <p className="mt-1 text-sm">Subiendo fotos iniciales...</p>}
          {photoError && (
            <div className="mt-2">
              <p role="alert" className="text-sm text-red-800">{photoError}</p>
              <button onClick={() => void uploadInitialImages(createdOrder._id, images)} disabled={uploading}
                className="mt-2 min-h-11 rounded-lg border border-red-300 bg-white px-4 font-semibold">Reintentar fotos</button>
            </div>
          )}
          {!uploading && !photoError && <p className="mt-1 text-sm">Carga de fotos completada.</p>}
          <Link to={`/orders/${createdOrder._id}`} className="mt-3 inline-flex min-h-11 items-center rounded-lg bg-emerald-700 px-4 font-bold text-white">
            Abrir orden
          </Link>
        </section>
      )}

      <form onSubmit={handleSubmit} className="grid gap-5">
        <fieldset disabled={Boolean(createdOrder) || mutation.isPending} className="grid gap-4">
          <label className="grid gap-2 text-sm font-medium">Titulo
            <input required value={titulo} onChange={(event) => setTitulo(event.target.value)} className="min-h-11 rounded-lg border px-3" />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-2 text-sm font-medium">Equipo o sector
              <input required value={equipoSector} onChange={(event) => setEquipoSector(event.target.value)} className="min-h-11 rounded-lg border px-3" />
            </label>
            <label className="grid gap-2 text-sm font-medium">Prioridad
              <select value={prioridad} onChange={(event) => setPrioridad(event.target.value as WorkOrderPriority)} className="min-h-11 rounded-lg border px-3">
                <option value="BAJA">Baja</option><option value="MEDIA">Media</option><option value="ALTA">Alta</option><option value="URGENTE">Urgente</option>
              </select>
            </label>
          </div>
          <label className="grid gap-2 text-sm font-medium">Descripcion tecnica
            <textarea required rows={4} value={descripcion} onChange={(event) => setDescripcion(event.target.value)} className="rounded-lg border px-3 py-3" />
          </label>

          {isManager && <WorkOrderScheduleFields value={schedule} onChange={setSchedule} />}

          {isManager && (
            <section className="grid gap-3 rounded-xl border p-4">
              <h2 className="font-bold">Asignacion de personal</h2>
              {usersQuery.isLoading ? <p className="text-sm">Cargando usuarios...</p> : usersQuery.isError ? (
                <p role="alert" className="text-sm text-red-700">Error al cargar supervisores y tecnicos.</p>
              ) : (
                <>
                  <label className="grid gap-2 text-sm">Supervisor responsable
                    <select value={supervisorId} onChange={(event) => setSupervisorId(event.target.value)}
                      className="min-h-11 rounded-lg border px-3">
                      <option value="">Sin asignar</option>
                      {supervisors.map((option) => <option key={option._id} value={option._id}>{option.nombre}</option>)}
                    </select>
                  </label>
                  <fieldset className="grid gap-2">
                    <legend className="text-sm">Tecnicos asignados</legend>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {technicians.map((option) => (
                        <label key={option._id} className="flex min-h-11 items-center gap-3 rounded-lg border border-slate-300 bg-white px-3">
                          <input type="checkbox" checked={technicianIds.includes(option._id)}
                            onChange={(event) => setTechnicianIds((current) => event.target.checked
                              ? [...current, option._id]
                              : current.filter((technicianId) => technicianId !== option._id))}
                            className="h-5 w-5" />
                          <span>{option.nombre}</span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                </>
              )}
            </section>
          )}

          <section className="grid gap-3 rounded-xl border p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-bold">Checklist: como hacer la tarea</h2>
              <button type="button" onClick={addChecklistStep} className="flex min-h-11 items-center gap-1 rounded-lg border px-3"><Plus size={17} /> Agregar paso</button>
            </div>
            {checklist.map((step, index) => (
              <div key={step.key} className="flex items-center gap-2">
                <span className="w-6 text-sm">{index + 1}.</span>
                <input value={step.instruccion} onChange={(event) => setChecklist((current) => current.map((item) => item.key === step.key ? { ...item, instruccion: event.target.value } : item))}
                  placeholder="Instruccion del paso" className="min-h-11 flex-1 rounded-lg border px-3" />
                <button type="button" aria-label="Quitar paso" onClick={() => setChecklist((current) => current.filter((item) => item.key !== step.key))}
                  className="flex min-h-11 min-w-11 items-center justify-center rounded-lg border"><X size={18} /></button>
              </div>
            ))}
            {checklist.length === 0 && <p className="text-sm text-slate-500">Sin pasos; puedes agregarlos luego.</p>}
          </section>

          <section className="grid gap-3 rounded-xl border p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-bold">Materiales y herramientas</h2>
              <button type="button" onClick={addMaterial} className="flex min-h-11 items-center gap-1 rounded-lg border px-3"><Plus size={17} /> Agregar item</button>
            </div>
            {materials.map((item, index) => (
              <fieldset key={index} className="grid gap-2 rounded-lg bg-slate-50 p-3 sm:grid-cols-2">
                <label className="grid gap-1 text-xs">Nombre
                  <input value={item.nombre} onChange={(event) => updateMaterial(index, { nombre: event.target.value })} className="min-h-11 rounded-lg border px-3 text-sm" />
                </label>
                <label className="grid gap-1 text-xs">Tipo
                  <select value={item.tipo} onChange={(event) => updateMaterial(index, { tipo: event.target.value as InventoryItemContract["tipo"] })} className="min-h-11 rounded-lg border px-3 text-sm">
                    <option value="MATERIAL">Material</option><option value="HERRAMIENTA">Herramienta</option>
                  </select>
                </label>
                <label className="grid gap-1 text-xs">Cantidad
                  <input type="number" min="0" step="any" value={item.cantidad} onChange={(event) => updateMaterial(index, { cantidad: Number(event.target.value) })} className="min-h-11 rounded-lg border px-3 text-sm" />
                </label>
                <label className="grid gap-1 text-xs">Unidad
                  <input value={item.unidad} onChange={(event) => updateMaterial(index, { unidad: event.target.value })} className="min-h-11 rounded-lg border px-3 text-sm" />
                </label>
                <label className="grid gap-1 text-xs">Condicion
                  <select value={item.condicion} onChange={(event) => updateMaterial(index, { condicion: event.target.value as InventoryItemContract["condicion"] })} className="min-h-11 rounded-lg border px-3 text-sm">
                    <option value="DISPONIBLE_USAR">Disponible para usar</option><option value="FALTANTE_COMPRAR">Faltante por comprar</option>
                  </select>
                </label>
                <label className="grid gap-1 text-xs">Costo estimado (opcional)
                  <input type="number" min="0" step="any" value={item.costoEstimado ?? ""} onChange={(event) => event.target.value === "" ? clearMaterialCost(index) : updateMaterial(index, { costoEstimado: Number(event.target.value) })}
                    className="min-h-11 rounded-lg border px-3 text-sm" />
                </label>
                <div className="flex items-center justify-between sm:col-span-2">
                  <span className="text-xs text-slate-600">{item.estadoCompra === "PENDIENTE_COMPRA" ? "Compra pendiente" : "No aplica compra"}</span>
                  <button type="button" onClick={() => setMaterials((current) => current.filter((_material, materialIndex) => materialIndex !== index))}
                    className="min-h-11 rounded-lg border px-3 text-sm">Quitar item</button>
                </div>
              </fieldset>
            ))}
            {materials.length === 0 && <p className="text-sm text-slate-500">No se requieren recursos declarados.</p>}
          </section>

          <section className="grid gap-3 rounded-xl border p-4">
            <h2 className="font-bold">Fotos iniciales: antes / diagnostico</h2>
            <label className="grid gap-2 text-sm">
              <span>Seleccionar una o varias imagenes</span>
              <input type="file" accept="image/*" capture="environment" multiple onChange={handleImages} className="min-h-11 rounded-lg border px-3 py-2" />
            </label>
            {images.length > 0 && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {images.map((image, index) => (
                  <figure key={`${image.file.name}-${index}`} className="relative overflow-hidden rounded-lg border">
                    <img src={image.previewUrl} alt={image.file.name} className="h-32 w-full object-cover" />
                    <figcaption className="truncate p-2 text-xs">{image.file.name}</figcaption>
                    <button type="button" onClick={() => removeImage(index)} aria-label={`Quitar ${image.file.name}`}
                      className="absolute right-1 top-1 flex min-h-10 min-w-10 items-center justify-center rounded-full bg-white/90"><X size={17} /></button>
                    {uploadedImages.includes(index) && <span className="absolute bottom-1 right-1 rounded bg-emerald-700 px-2 py-1 text-xs text-white">Subida</span>}
                  </figure>
                ))}
              </div>
            )}
          </section>
        </fieldset>

        {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{error}</p>}
        {photoError && !createdOrder && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{photoError}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => navigate("/orders")} className="min-h-11 rounded-lg border px-4">Volver a ordenes</button>
          {!createdOrder && (
            <button disabled={mutation.isPending || (isManager && usersQuery.isLoading)} className="min-h-11 rounded-lg bg-amber-400 px-5 font-bold text-slate-950 disabled:opacity-60">
              {mutation.isPending ? "Creando orden..." : user?.rol === "TECNICO" ? "Crear reporte" : "Crear orden"}
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
