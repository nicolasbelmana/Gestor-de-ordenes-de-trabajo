import { NavLink, Outlet } from "react-router-dom";
import { CalendarDays, ClipboardCheck, ClipboardList, LogOut, UsersRound } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { NotificationBell } from "./NotificationBell";

export function AppLayout(): JSX.Element {
  const { user, logout } = useAuth();

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      <header className="sticky top-0 z-20 flex min-h-16 items-center justify-between border-b bg-white px-4 py-3 shadow-sm">
        <div>
          <p className="font-bold">Mantenimiento</p>
          <p className="text-xs text-slate-500">{user?.nombre} · {user?.rol}</p>
        </div>
        <div className="flex items-center gap-1">
          <NotificationBell />
          <button onClick={logout} className="flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm" aria-label="Cerrar sesion">
            <LogOut size={18} />
            <span className="hidden sm:inline">Salir</span>
          </button>
        </div>
      </header>

      <nav className="flex gap-2 overflow-x-auto border-b bg-white px-3 py-2" aria-label="Navegacion principal">
        <NavLink to="/orders" className={({ isActive }) => `flex min-h-11 items-center gap-2 rounded-lg px-4 ${isActive ? "bg-slate-900 text-white" : "bg-slate-100"}`}>
          <ClipboardList size={18} /> Ordenes
        </NavLink>
        <NavLink to="/calendar" className={({ isActive }) => `flex min-h-11 items-center gap-2 rounded-lg px-4 ${isActive ? "bg-slate-900 text-white" : "bg-slate-100"}`}>
          <CalendarDays size={18} /> Calendario
        </NavLink>
        {user?.rol === "JEFE" && (
          <NavLink to="/approvals" className={({ isActive }) => `flex min-h-11 items-center gap-2 rounded-lg px-4 ${isActive ? "bg-slate-900 text-white" : "bg-slate-100"}`}>
            <ClipboardCheck size={18} /> Autorizaciones
          </NavLink>
        )}
        {user?.rol === "JEFE" && (
          <NavLink to="/users" className={({ isActive }) => `flex min-h-11 items-center gap-2 rounded-lg px-4 ${isActive ? "bg-slate-900 text-white" : "bg-slate-100"}`}>
            <UsersRound size={18} /> Usuarios
          </NavLink>
        )}
      </nav>

      <main className="mx-auto max-w-7xl p-3 sm:p-5">
        <Outlet />
      </main>
    </div>
  );
}
