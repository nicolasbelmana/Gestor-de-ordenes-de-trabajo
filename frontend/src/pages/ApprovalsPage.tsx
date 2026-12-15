import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { approveWorkOrder, getPendingApprovals, rejectWorkOrder } from "../api/workOrders";
import { ActionModal } from "../components/ui/ActionModal";
import type { WorkOrderContract } from "../types/contracts";

export function ApprovalsPage(): JSX.Element {
  const queryClient = useQueryClient();
  const [approving, setApproving] = useState<WorkOrderContract | null>(null);
  const [rejecting, setRejecting] = useState<WorkOrderContract | null>(null);
  const [observacion, setObservacion] = useState("");

  const query = useQuery({
    queryKey: ["pending-approvals"],
    queryFn: getPendingApprovals
  });
  const approve = useMutation({
    mutationFn: approveWorkOrder,
    onSuccess: async () => {
      setApproving(null);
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
                  <button onClick={() => setApproving(order)} disabled={approve.isPending} className="min-h-11 rounded-lg bg-emerald-600 px-4 font-bold text-white disabled:opacity-60">Aprobar</button>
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

      <ActionModal
        open={Boolean(approving)}
        title={approving ? `Aprobar solicitud de ${approving.codigo}` : "Aprobar solicitud"}
        description={approving
          ? `La orden avanzara a ${approving.solicitudCambio?.estadoDestino ?? "el siguiente estado"}.`
          : ""}
        confirmLabel="Confirmar aprobacion"
        isLoading={approve.isPending}
        onClose={() => setApproving(null)}
        onConfirm={() => {
          if (approving) approve.mutate(approving._id);
        }}
      >
        {approve.isError && <p role="alert" className="mb-3 text-sm text-red-700">No se pudo aprobar la solicitud. Intenta nuevamente.</p>}
        {approving?.solicitudCambio?.estadoDestino === "PROCESO" && approving.materialesHerramientas.some(
          (item) => item.condicion === "FALTANTE_COMPRAR" && item.estadoCompra === "PENDIENTE_COMPRA"
        ) && (
          <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm font-semibold text-amber-900">
            Hay {approving.materialesHerramientas.filter(
              (item) => item.condicion === "FALTANTE_COMPRAR" && item.estadoCompra === "PENDIENTE_COMPRA"
            ).length} items pendientes de compra. La aprobacion puede continuar.
          </p>
        )}
        {approving?.solicitudCambio?.estadoDestino === "TERMINADA" && (
          (() => {
            const incomplete = approving.checklist.filter((step) => !step.completado).length;
            const missingAfterPhoto = !(approving.fotos ?? []).some((photo) => photo.categoria === "DESPUES");
            if (incomplete === 0 && !missingAfterPhoto) return null;
            return (
              <p className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
                {incomplete > 0 && `${incomplete} paso(s) del checklist siguen incompletos.`}
                {incomplete > 0 && missingAfterPhoto && " "}
                {missingAfterPhoto && "No hay fotos de evidencia DESPUES."}
                {" "}Esta advertencia no bloquea la aprobacion.
              </p>
            );
          })()
        )}
      </ActionModal>

      <ActionModal
        open={Boolean(rejecting)}
        title="Motivo del rechazo"
        description={rejecting ? `Indica por que se rechaza la solicitud de ${rejecting.codigo}.` : ""}
        confirmLabel="Confirmar rechazo"
        destructive
        canConfirm={observacion.trim().length >= 3}
        isLoading={reject.isPending}
        onClose={() => setRejecting(null)}
        onConfirm={() => {
          if (rejecting) reject.mutate({ id: rejecting._id, observation: observacion.trim() });
        }}
      >
        <label className="grid gap-2 text-sm font-medium" htmlFor="approval-reject-observation">Observacion obligatoria
          <textarea id="approval-reject-observation" required minLength={3} value={observacion}
            onChange={(event) => setObservacion(event.target.value)}
            className="min-h-28 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900" />
        </label>
        {reject.isError && <p role="alert" className="mt-3 text-sm text-red-700">Debes indicar una observacion valida.</p>}
      </ActionModal>
    </div>
  );
}
