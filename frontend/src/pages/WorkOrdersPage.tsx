import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Plus } from "lucide-react";
import axios from "axios";
import { listWorkOrders } from "../api/workOrders";
import { useAuth } from "../context/AuthContext";
import type { WorkOrderContract, WorkOrderState } from "../types/contracts";
import { CalendarSyncStatus } from "../components/ui/CalendarSyncStatus";
import { formatScheduleDate } from "../utils/workOrderSchedule";

const columns: Array<{ state: WorkOrderState; label: string }> = [
  { state: "PREPARACION", label: "Preparacion" },
  { state: "PROCESO", label: "Proceso" },
  { state: "TERMINADA", label: "Terminada" }
];

function elapsed(order: WorkOrderContract): string {
  const stage = order.estado === "PREPARACION"
    ? order.tiemposEtapa.preparacionMs
      ? order.tiemposEtapa.preparacionMs
      : Date.now() - new Date(order.tiemposEtapa.preparacionInicio).getTime()
    : order.estado === "PROCESO"
      ? order.tiemposEtapa.procesoMs
        ? order.tiemposEtapa.procesoMs
        : order.tiemposEtapa.procesoInicio
          ? Date.now() - new Date(order.tiemposEtapa.procesoInicio).getTime()
          : 0
      : (order.tiemposEtapa.preparacionMs ?? 0) + (order.tiemposEtapa.procesoMs ?? 0);
  const minutes = Math.max(0, Math.floor(stage / 60000));
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

function priorityClass(priority: WorkOrderContract["prioridad"]): string {
  if (priority === "URGENTE") return "bg-red-600 text-white";
  if (priority === "ALTA") return "bg-orange-500 text-white";
  if (priority === "MEDIA") return "bg-amber-200 text-amber-950";
  return "bg-slate-200 text-slate-700";
}

export function WorkOrdersPage(): JSX.Element {
  const { user } = useAuth();
  const [mode, setMode] = useState<"kanban" | "list">("kanban");
  const [busqueda, setBusqueda] = useState("");
  const [estado, setEstado] = useState("");
  const [prioridad, setPrioridad] = useState("");
  const [pendientesAprobacion, setPendientesAprobacion] = useState("");

  const params = useMemo<Record<string, string | number | boolean>>(() => {
    const result: Record<string, string | number | boolean> = { limit: 100 };
    if (busqueda) result.busqueda = busqueda;
    if (estado) result.estado = estado;
    if (prioridad) result.prioridad = prioridad;
    if (pendientesAprobacion) result.pendientesAprobacion = pendientesAprobacion;
    return result;
  }, [busqueda, estado, prioridad, pendientesAprobacion]);

  const query = useQuery({
    queryKey: ["work-orders", params],
    queryFn: () => listWorkOrders(params)
  });

  const items = query.data?.items ?? [];
  const errorMessage = query.error
    ? axios.isAxiosError(query.error)
      ? (typeof query.error.response?.data === "object"
        && query.error.response.data !== null
        && "message" in query.error.response.data
        ? String(query.error.response.data.message)
        : query.error.message)
      : "No se pudieron cargar las ordenes."
    : "";

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold">Ordenes de Trabajo</h1>
        <div className="flex gap-2">
          <button onClick={() => setMode(mode === "kanban" ? "list" : "kanban")} className="min-h-11 rounded-lg border bg-white px-4">
            {mode === "kanban" ? "Vista lista" : "Vista kanban"}
          </button>
          {(user?.rol === "JEFE" || user?.rol === "SUPERVISOR" || user?.rol === "TECNICO") && (
            <Link to="/orders/new" className="flex min-h-11 items-center gap-2 rounded-lg bg-amber-400 px-4 font-bold text-slate-950">
              <Plus size={18} /> {user?.rol === "TECNICO" ? "Reportar falla" : "Nueva orden"}
            </Link>
          )}
        </div>
      </div>

      {query.isLoading && (
        <section className="mb-4 rounded-xl bg-white p-6" aria-live="polite">Cargando ordenes...</section>
      )}
      {query.isError && (
        <section role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">
          <p className="font-bold">Error al cargar las ordenes</p>
          <p className="mt-1 text-sm">{errorMessage}</p>
          <button type="button" onClick={() => void query.refetch()}
            className="mt-3 min-h-11 rounded-lg border border-red-300 bg-white px-4 font-semibold">
            Reintentar
          </button>
        </section>
      )}

      <section className="mb-4 grid gap-2 rounded-xl bg-white p-3 sm:grid-cols-2 lg:grid-cols-5" aria-label="Filtros">
        <input aria-label="Buscar" value={busqueda} onChange={(event) => setBusqueda(event.target.value)} placeholder="Codigo o titulo"
          className="min-h-11 rounded-lg border px-3" />
        <select aria-label="Estado" value={estado} onChange={(event) => setEstado(event.target.value)} className="min-h-11 rounded-lg border px-3">
          <option value="">Todos los estados</option>
          <option value="PREPARACION">Preparacion</option><option value="PROCESO">Proceso</option><option value="TERMINADA">Terminada</option>
        </select>
        <select aria-label="Prioridad" value={prioridad} onChange={(event) => setPrioridad(event.target.value)} className="min-h-11 rounded-lg border px-3">
          <option value="">Todas las prioridades</option>
          <option value="BAJA">Baja</option><option value="MEDIA">Media</option><option value="ALTA">Alta</option><option value="URGENTE">Urgente</option>
        </select>
        <select aria-label="Aprobacion" value={pendientesAprobacion} onChange={(event) => setPendientesAprobacion(event.target.value)} className="min-h-11 rounded-lg border px-3">
          <option value="">Todas</option><option value="true">Pendientes de aprobacion</option>
        </select>
      </section>

      {query.isLoading || query.isError ? null : items.length === 0 ? (
        <section className="rounded-xl border border-dashed bg-white p-10 text-center text-slate-500">No hay ordenes que coincidan.</section>
      ) : mode === "kanban" ? (
        <div className="grid gap-3 lg:grid-cols-3">
          {columns.map((column) => {
            const columnItems = items.filter((item) => item.estado === column.state);
            return (
              <section key={column.state} className="min-h-64 rounded-xl bg-slate-200 p-3">
                <h2 className="mb-3 font-bold">{column.label} <span className="text-slate-500">({columnItems.length})</span></h2>
                <div className="space-y-3">
                  {columnItems.map((order) => (
                    <Link key={order._id} to={`/orders/${order._id}`} className="block rounded-xl border-l-4 border-slate-700 bg-white p-4 shadow-sm">
                      <div className="flex justify-between gap-2">
                        <strong>{order.codigo}</strong>
                        <span className={`rounded-full px-2 py-1 text-xs font-bold ${priorityClass(order.prioridad)}`}>{order.prioridad}</span>
                      </div>
                      <p className="mt-2 font-semibold">{order.titulo}</p>
                      <p className="mt-1 text-sm text-slate-500">{order.equipoSector}</p>
                      <p className="mt-3 text-sm font-medium">Tiempo: {elapsed(order)}</p>
                      {order.fechaProgramadaInicio && order.fechaProgramadaFin && (
                        <p className="mt-2 text-sm text-slate-700">
                          Programada: {formatScheduleDate(order.fechaProgramadaInicio)} – {formatScheduleDate(order.fechaProgramadaFin)} ({order.duracionDias ?? 1} {order.duracionDias === 1 ? "día" : "días"})
                        </p>
                      )}
                      <CalendarSyncStatus status={order.googleCalendarSyncEstado} error={order.googleCalendarError} />
                      {order.solicitudCambio?.activa && <span className="mt-3 inline-block rounded bg-amber-100 px-2 py-1 text-xs font-bold text-amber-900">Pendiente de aprobacion</span>}
                    </Link>
                  ))}
                  {columnItems.length === 0 && <p className="rounded-lg border border-dashed p-5 text-center text-sm text-slate-500">Sin ordenes</p>}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl bg-white">
          <table className="min-w-full text-left">
            <thead className="border-b text-sm text-slate-500"><tr><th className="p-3">Codigo</th><th className="p-3">Titulo</th><th className="p-3">Estado</th><th className="p-3">Prioridad</th><th className="p-3">Programación</th><th className="p-3">Sincronización</th><th className="p-3">Tiempo</th></tr></thead>
            <tbody>{items.map((order) => (
              <tr key={order._id} className="border-b last:border-0">
                <td className="p-3 font-bold"><Link to={`/orders/${order._id}`} className="underline">{order.codigo}</Link></td><td className="p-3">{order.titulo}</td><td className="p-3">{order.estado}</td>
                <td className="p-3">{order.prioridad}</td>
                <td className="p-3">{order.fechaProgramadaInicio && order.fechaProgramadaFin
                  ? `${formatScheduleDate(order.fechaProgramadaInicio)} – ${formatScheduleDate(order.fechaProgramadaFin)}`
                  : "Sin programar"}</td>
                <td className="p-3"><CalendarSyncStatus status={order.googleCalendarSyncEstado} error={order.googleCalendarError} /></td>
                <td className="p-3">{elapsed(order)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}
