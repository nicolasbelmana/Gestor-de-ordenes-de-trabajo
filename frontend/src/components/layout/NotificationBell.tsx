import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, Check, ExternalLink } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type NotificationContract
} from "../../api/detail";

const notificationsKey = ["notifications"] as const;
type NotificationsResponse = Awaited<ReturnType<typeof listNotifications>>;

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Fecha no disponible"
    : new Intl.DateTimeFormat("es", { dateStyle: "short", timeStyle: "short" }).format(date);
}

export function NotificationBell(): JSX.Element {
  const [isOpen, setIsOpen] = useState(false);
  const [actionError, setActionError] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();

  const query = useQuery({
    queryKey: notificationsKey,
    queryFn: listNotifications,
    refetchInterval: 30000,
    retry: false
  });

  const markRead = useMutation({
    mutationFn: markNotificationRead,
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: notificationsKey });
      const previous = queryClient.getQueryData<NotificationsResponse>(notificationsKey);
      queryClient.setQueryData<NotificationsResponse>(notificationsKey, (current) => {
        if (!current) return current;
        const wasUnread = current.items.some((item) => item._id === id && !item.leida);
        return {
          ...current,
          unreadCount: Math.max(0, current.unreadCount - (wasUnread ? 1 : 0)),
          items: current.items.map((item) => item._id === id ? { ...item, leida: true } : item)
        };
      });
      setActionError("");
      return { previous };
    },
    onError: (_error, _id, context) => {
      if (context?.previous) queryClient.setQueryData(notificationsKey, context.previous);
      setActionError("No se pudo actualizar la notificacion. Intenta nuevamente.");
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: notificationsKey })
  });

  const markAllRead = useMutation({
    mutationFn: markAllNotificationsRead,
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: notificationsKey });
      const previous = queryClient.getQueryData<NotificationsResponse>(notificationsKey);
      queryClient.setQueryData<NotificationsResponse>(notificationsKey, (current) => current
        ? { ...current, unreadCount: 0, items: current.items.map((item) => ({ ...item, leida: true })) }
        : current);
      setActionError("");
      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) queryClient.setQueryData(notificationsKey, context.previous);
      setActionError("No se pudieron marcar todas como leidas. Intenta nuevamente.");
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: notificationsKey })
  });

  useEffect(() => {
    if (!isOpen) return;
    const closeOnOutside = (event: Event): void => {
      if (event.target instanceof Node && !containerRef.current?.contains(event.target)) setIsOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent): void => {
      if (event.key === "Escape") setIsOpen(false);
    };
    document.addEventListener("mousedown", closeOnOutside);
    document.addEventListener("touchstart", closeOnOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeOnOutside);
      document.removeEventListener("touchstart", closeOnOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [isOpen]);

  useEffect(() => {
    setIsOpen(false);
  }, [location.pathname]);

  async function togglePanel(): Promise<void> {
    const nextOpen = !isOpen;
    setIsOpen(nextOpen);
    if (nextOpen) {
      setActionError("");
      await query.refetch();
    }
  }

  async function openNotification(notification: NotificationContract): Promise<void> {
    if (!notification.leida) await markRead.mutateAsync(notification._id);
    setIsOpen(false);
    if (notification.workOrderId) navigate(`/orders/${notification.workOrderId}`);
  }

  function markOneWithoutNavigation(event: ReactMouseEvent<HTMLButtonElement>, id: string): void {
    event.stopPropagation();
    markRead.mutate(id);
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => void togglePanel()}
        aria-label={`Notificaciones${(query.data?.unreadCount ?? 0) ? `, ${query.data?.unreadCount} sin leer` : ""}`}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        className="relative flex min-h-11 min-w-11 items-center justify-center rounded-lg hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
      >
        <Bell size={20} />
        {(query.data?.unreadCount ?? 0) > 0 && (
          <span className="absolute right-0.5 top-0.5 min-w-5 rounded-full bg-red-600 px-1 text-center text-xs font-bold leading-5 text-white">
            {query.data?.unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <section
          role="dialog"
          aria-label="Notificaciones"
          className="fixed inset-x-3 top-16 z-50 max-h-[28rem] overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-xl sm:absolute sm:inset-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96"
        >
          <header className="flex items-start justify-between gap-3 border-b border-slate-200 p-4">
            <div>
              <h2 className="font-bold">Notificaciones</h2>
              <p className="text-sm text-slate-600">{query.data?.unreadCount ?? 0} sin leer</p>
            </div>
            {(query.data?.unreadCount ?? 0) > 0 && (
              <button
                type="button"
                onClick={() => markAllRead.mutate()}
                disabled={markAllRead.isPending}
                className="min-h-11 rounded-lg px-2 text-left text-sm font-semibold text-blue-800 hover:bg-blue-50 disabled:opacity-50"
              >
                {markAllRead.isPending ? "Actualizando..." : "Marcar todas como leidas"}
              </button>
            )}
          </header>

          {actionError && <p role="alert" className="m-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{actionError}</p>}
          {query.isLoading ? (
            <p className="p-6 text-center text-sm text-slate-600" aria-live="polite">Cargando notificaciones...</p>
          ) : query.isError ? (
            <div className="p-5 text-center">
              <p role="alert" className="text-sm text-red-800">No se pudieron cargar las notificaciones.</p>
              <button type="button" onClick={() => void query.refetch()} className="mt-3 min-h-11 rounded-lg border border-slate-300 bg-white px-4 font-semibold">
                Reintentar
              </button>
            </div>
          ) : (query.data?.items.length ?? 0) === 0 ? (
            <p className="p-6 text-center text-sm text-slate-600">No tienes notificaciones</p>
          ) : (
            <ul className="max-h-[20rem] divide-y divide-slate-100 overflow-y-auto">
              {query.data?.items.map((notification) => (
                <li key={notification._id} className={notification.leida ? "bg-white text-slate-600" : "bg-amber-50/60 text-slate-900"}>
                  <div className="flex items-start gap-2 p-3">
                    <button
                      type="button"
                      onClick={() => void openNotification(notification).catch(() => undefined)}
                      className="min-h-11 min-w-0 flex-1 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
                    >
                      <span className="flex items-center gap-2">
                        {!notification.leida && <span aria-label="Sin leer" className="h-2 w-2 shrink-0 rounded-full bg-amber-600" />}
                        <span className={`line-clamp-1 text-sm ${notification.leida ? "font-medium" : "font-bold"}`}>{notification.titulo}</span>
                        {notification.workOrderId && <ExternalLink size={14} className="shrink-0" aria-label="Abrir orden" />}
                      </span>
                      <span className="mt-1 block text-sm">{notification.mensaje}</span>
                      <time className="mt-1 block text-xs text-slate-500" dateTime={notification.createdAt}>{formatDate(notification.createdAt)}</time>
                    </button>
                    {!notification.leida && (
                      <button
                        type="button"
                        aria-label="Marcar como leida"
                        title="Marcar como leida"
                        onClick={(event) => markOneWithoutNavigation(event, notification._id)}
                        disabled={markRead.isPending}
                        className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-white disabled:opacity-50"
                      >
                        <Check size={18} />
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
