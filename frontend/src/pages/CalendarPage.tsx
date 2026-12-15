import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import axios from "axios";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { listCalendarWorkOrders } from "../api/workOrders";
import type { WorkOrderContract, WorkOrderState } from "../types/contracts";
import {
  calendarDateKey,
  calendarRange,
  getMonthCalendarDates
} from "../utils/workOrderSchedule";

const weekdays = ["Lun", "Mar", "Mie", "Jue", "Vie", "Sab", "Dom"];

function currentUtcMonth(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

function monthLabel(month: Date): string {
  return new Intl.DateTimeFormat("es-AR", {
    month: "long",
    year: "numeric",
    timeZone: "UTC"
  }).format(month);
}

function statusClass(state: WorkOrderState): string {
  if (state === "PROCESO") return "bg-amber-100 text-amber-950";
  if (state === "TERMINADA") return "bg-emerald-100 text-emerald-950";
  return "bg-sky-100 text-sky-950";
}

function ordersForDay(orders: WorkOrderContract[], day: string): WorkOrderContract[] {
  return orders.filter((order) => {
    const start = order.fechaProgramadaInicio?.slice(0, 10);
    const end = order.fechaProgramadaFin?.slice(0, 10);
    return Boolean(start && end && start <= day && day <= end);
  });
}

export function CalendarPage(): JSX.Element {
  const [month, setMonth] = useState(currentUtcMonth);
  const [state, setState] = useState("");
  const [sector, setSector] = useState("");
  const dates = useMemo(() => getMonthCalendarDates(month), [month]);
  const weeks = useMemo(() => {
    const rows: Date[][] = [];
    for (let index = 0; index < dates.length; index += 7) {
      rows.push(dates.slice(index, index + 7));
    }
    return rows;
  }, [dates]);
  const range = useMemo(() => calendarRange(month), [month]);
  const params = useMemo<Record<string, string | number | boolean>>(() => ({
    limit: 100,
    ...range,
    ...(state ? { estado: state } : {}),
    ...(sector.trim() ? { equipoSector: sector.trim() } : {})
  }), [range, sector, state]);
  const query = useQuery({
    queryKey: ["work-order-calendar", params],
    queryFn: () => listCalendarWorkOrders(params),
    retry: false
  });

  const items = query.data?.items ?? [];
  const errorMessage = query.error
    ? axios.isAxiosError(query.error) ? query.error.message : "No se pudo cargar el calendario."
    : "";

  function changeMonth(offset: number): void {
    setMonth((current) => new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth() + offset, 1)));
  }

  return (
    <section className="grid gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white p-4">
        <div>
          <h1 className="text-xl font-bold">Calendario de Órdenes de Trabajo</h1>
          <p className="mt-1 text-sm text-slate-600">Las fechas de fin se muestran como días inclusivos.</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" aria-label="Mes anterior" onClick={() => changeMonth(-1)}
            className="flex min-h-11 min-w-11 items-center justify-center rounded-lg border bg-white text-slate-900">
            <ChevronLeft size={20} />
          </button>
          <h2 aria-live="polite" className="min-w-36 text-center font-semibold capitalize">{monthLabel(month)}</h2>
          <button type="button" aria-label="Mes siguiente" onClick={() => changeMonth(1)}
            className="flex min-h-11 min-w-11 items-center justify-center rounded-lg border bg-white text-slate-900">
            <ChevronRight size={20} />
          </button>
          <button type="button" onClick={() => setMonth(currentUtcMonth())}
            className="min-h-11 rounded-lg border bg-white px-3 text-sm font-semibold text-slate-900">Hoy</button>
        </div>
      </header>

      <section className="grid gap-3 rounded-xl bg-white p-3 sm:grid-cols-2" aria-label="Filtros del calendario">
        <label className="grid gap-1 text-sm font-medium text-slate-900">
          Estado
          <select aria-label="Filtrar por estado" value={state} onChange={(event) => setState(event.target.value)}
            className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-slate-900">
            <option value="">Todos los estados</option>
            <option value="PREPARACION">Preparación</option>
            <option value="PROCESO">Proceso</option>
            <option value="TERMINADA">Terminada</option>
          </select>
        </label>
        <label className="grid gap-1 text-sm font-medium text-slate-900">
          Sector
          <input aria-label="Filtrar por sector" value={sector} onChange={(event) => setSector(event.target.value)}
            className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-slate-900" />
        </label>
      </section>

      {query.isLoading && <p role="status" className="rounded-xl bg-white p-5">Cargando calendario...</p>}
      {query.isError && (
        <section role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-900">
          <p className="font-bold">Error al cargar el calendario</p>
          <p className="mt-1 text-sm">{errorMessage}</p>
          <button type="button" onClick={() => void query.refetch()}
            className="mt-3 min-h-11 rounded-lg border border-red-300 bg-white px-4 font-semibold">Reintentar</button>
        </section>
      )}
      {!query.isLoading && !query.isError && items.length === 0 && (
        <p className="rounded-xl border border-dashed bg-white p-4 text-center text-slate-600">
          No hay órdenes programadas para este período y filtros.
        </p>
      )}

      {!query.isError && (
        <div className="rounded-xl bg-white p-2">
          <div role="grid" aria-label="Calendario mensual">
            <div className="grid grid-cols-7" role="row">
              {weekdays.map((weekday) => (
                <div key={weekday} role="columnheader" className="border-b p-2 text-center text-xs font-bold text-slate-600">{weekday}</div>
              ))}
            </div>
            {weeks.map((week, index) => (
              <div key={`${calendarDateKey(week[0] ?? month)}-${index}`} className="grid grid-cols-7" role="row">
                {week.map((date) => {
                  const day = calendarDateKey(date);
                  const isCurrentMonth = date.getUTCMonth() === month.getUTCMonth();
                  const dayOrders = ordersForDay(items, day);
                  return (
                    <div key={day} role="gridcell" aria-label={day}
                      className={`min-h-28 border-b border-r p-1 ${isCurrentMonth ? "bg-white" : "bg-slate-50 text-slate-400"}`}>
                      <p className="px-1 py-1 text-xs font-semibold">{date.getUTCDate()}</p>
                      <div className="grid gap-1">
                        {dayOrders.map((order) => (
                          <Link
                            key={order._id}
                            to={`/orders/${order._id}`}
                            title={`${order.codigo} · ${order.titulo}`}
                            className={`flex min-h-11 items-center truncate rounded px-1 text-[10px] font-semibold sm:px-2 sm:text-xs ${statusClass(order.estado)}`}
                          >
                            {order.codigo}
                          </Link>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
