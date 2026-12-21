import { Navigate, Outlet, Route, Routes } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { AppLayout } from "../components/layout/AppLayout";
import { LoginPage } from "../pages/LoginPage";
import { WorkOrdersPage } from "../pages/WorkOrdersPage";
import { CreateWorkOrderPage } from "../pages/CreateWorkOrderPage";
import { ApprovalsPage } from "../pages/ApprovalsPage";
import { WorkOrderDetailPage } from "../pages/WorkOrderDetailPage";
import { CalendarPage } from "../pages/CalendarPage";
import { UsersPage } from "../pages/UsersPage";

function ProtectedLayout(): JSX.Element {
  const { user, loading } = useAuth();
  if (loading) return <main className="flex min-h-screen items-center justify-center">Cargando sesion...</main>;
  if (!user) return <Navigate to="/login" replace />;
  return <Outlet />;
}

function JefeRoute(): JSX.Element {
  const { user } = useAuth();
  if (user?.rol !== "JEFE") return <Navigate to="/orders" replace />;
  return <Outlet />;
}

export function AppRouter(): JSX.Element {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<ProtectedLayout />}>
        <Route element={<AppLayout />}>
          <Route path="/orders" element={<WorkOrdersPage />} />
          <Route path="/calendar" element={<CalendarPage />} />
          <Route path="/orders/new" element={<CreateWorkOrderPage />} />
          <Route path="/orders/:id" element={<WorkOrderDetailPage />} />
          <Route element={<JefeRoute />}>
            <Route path="/approvals" element={<ApprovalsPage />} />
            <Route path="/users" element={<UsersPage />} />
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/orders" replace />} />
    </Routes>
  );
}
