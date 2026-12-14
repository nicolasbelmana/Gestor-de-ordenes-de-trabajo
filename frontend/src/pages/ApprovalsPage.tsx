import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { approveWorkOrder, getPendingApprovals, rejectWorkOrder } from "../api/workOrders";
import type { WorkOrderContract } from "../types/contracts";

export function ApprovalsPage(): JSX.Element {
  const queryClient = useQueryClient();
  const [rejecting, setRejecting] = useState<WorkOrderContract | null>(null);
  const [observacion, setObservacion] = useState("");

  const query = useQuery({
    queryKey: ["pending-approvals"],
    queryFn: getPendingApprovals
  });
  const approve = useMutation({
    mutationFn: approveWorkOrder,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["pending-approvals"] }),
        queryClient.invalidateQueries({ queryKey: ["work-orders"] })
      ]);
    }
  });
  const reject = useMutation({
    mutationFn: ({ id, observation }: { id: string; observation: string }) => rejectWorkOrder(id, observation),
    onSuccess: async () => {
      setRejecting(null);
      setObservacion("");
      await queryClient.invalidateQueries({ queryKey: ["pending-approvals"] });
      await queryClient.invalidateQueries({ queryKey: ["work-orders"] });
    }
  });

  if (query.isLoading) return <section className="rounded-xl bg-white p-6">Cargando solicitudes...</section>;
  if (query.isError) return <section role="alert" className="rounded-xl bg-red-50 p-6 text-red-800">Error al cargar autorizaciones.</section>;

  const items = query.data?.items ?? [];
  return (
    <div>
      <h1 className="mb-4 text-xl font-bold">Bandeja de Autorizaciones</h1>
      {items.length === 0 ? (
        <section className="rounded-xl border border-dashed bg-white p-10 text-center text-slate-500">No hay solicitudes pendientes.</section>
      ) : (
        <div className="space-y-3">
          {items.map((order) => (
            <article key={order._id} className="rounded-xl bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <strong>{order.codigo}</strong>
                  <h2 className="mt-1 text-lg font-semibold">{order.titulo}</h2>
                  <p className="text-sm text-slate-500">{order.equipoSector} · Solicita pasar a {order.solicitudCambio?.estadoDestino}</p>
                  {order.solicitudCambio?.notaSolicitante && <p className="mt-2 rounded bg-slate-100 p-2 text-sm">Nota: {order.solicitudCambio.notaSolicitante}</p>}
                </div>
                <div className="flex gap-2">
                  <button onClick={() => approve.mutate(order._id)} disabled={approve.isPending} className="min-h-11 rounded-lg bg-emerald-600 px-4 font-bold text-white disabled:opacity-60">Aprobar</button>
                  <button onClick={() => { setRejecting(order); setObservacion(""); }} className="min-h-11 rounded-lg bg-red-600 px-4 font-bold text-white">Rechazar</button>
                </div>
              </div>
              {order.materialesHerramientas.some((item) => item.condicion === "FALTANTE_COMPRAR" && item.estadoCompra === "PENDIENTE_COMPRA") && (
                <p className="mt-3 rounded-lg bg-amber-100 px-3 py-2 text-sm font-bold text-amber-900">Alerta: existen compras pendientes</p>
              )}
            </article>
          ))}
        </div>
      )}

      {rejecting && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-3 sm:items-center" role="dialog" aria-modal="true">
          <section className="w-full max-w-md rounded-xl bg-white p-5">
            <h2 className="font-bold">Motivo del rechazo</h2>
            <label className="mt-3 block text-sm">Observacion obligatoria
              <textarea required minLength={3} value={observacion} onChange={(event) => setObservacion(event.target.value)} className="mt-2 min-h-28 w-full rounded-lg border px-3 py-2" />
            </label>
            {reject.isError && <p role="alert" className="mt-3 text-sm text-red-700">Debes indicar una observacion valida.</p>}
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setRejecting(null)} className="min-h-11 rounded-lg border px-4">Cancelar</button>
              <button disabled={observacion.trim().length < 3 || reject.isPending} onClick={() => reject.mutate({ id: rejecting._id, observation: observacion.trim() })}
                className="min-h-11 rounded-lg bg-red-600 px-4 font-bold text-white disabled:opacity-50">Confirmar rechazo</button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
