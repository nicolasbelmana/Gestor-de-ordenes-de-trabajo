import type { WorkOrderContract } from "../../types/contracts";

interface CalendarSyncStatusProps {
  status: WorkOrderContract["googleCalendarSyncEstado"] | undefined;
  error: string | undefined;
}

export function CalendarSyncStatus({ status, error }: CalendarSyncStatusProps): JSX.Element {
  if (status === "sincronizado") {
    return <span className="text-sm text-emerald-800">Google Calendar: sincronizado</span>;
  }
  if (status === "error") {
    return <span className="text-sm text-red-800" title={error}>Google Calendar: error de sincronización</span>;
  }
  if (status === "no_configurado") {
    return <span className="text-sm text-slate-600">Google Calendar: no configurado</span>;
  }
  return <span className="text-sm text-slate-600">Google Calendar: pendiente</span>;
}
