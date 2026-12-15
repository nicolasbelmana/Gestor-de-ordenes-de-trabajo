import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createWorkOrder, getAssignableUsers } from "../api/workOrders";
import { useAuth } from "../context/AuthContext";
import { CreateWorkOrderPage } from "../pages/CreateWorkOrderPage";
import type { AuthUserContract, UserRole, WorkOrderContract } from "../types/contracts";

vi.mock("../api/workOrders", () => ({
  createWorkOrder: vi.fn(),
  getAssignableUsers: vi.fn()
}));

vi.mock("../api/detail", () => ({
  uploadPhoto: vi.fn()
}));

vi.mock("../context/AuthContext", () => ({
  useAuth: vi.fn()
}));

const createdOrder: WorkOrderContract = {
  _id: "507f1f77bcf86cd799439011",
  codigo: "OT-2026-0001",
  titulo: "Revisar bomba",
  equipoSector: "Linea 1",
  prioridad: "MEDIA",
  descripcion: "Revisar funcionamiento",
  estado: "PREPARACION",
  creador: "507f1f77bcf86cd799439012",
  tecnicosAsignados: [],
  checklist: [],
  materialesHerramientas: [],
  tiemposEtapa: { preparacionInicio: "2026-03-01T00:00:00.000Z" }
};

function renderCreatePage(role: UserRole): QueryClient {
  const user: AuthUserContract = {
    id: "507f1f77bcf86cd799439012",
    nombre: "Usuario de prueba",
    email: "usuario@example.test",
    rol: role,
    activo: true
  };
  vi.mocked(useAuth).mockReturnValue({
    user,
    loading: false,
    login: async () => {},
    logout: () => {}
  });

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <CreateWorkOrderPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
  return queryClient;
}

async function fillRequiredFields(): Promise<void> {
  fireEvent.change(screen.getByLabelText("Titulo"), { target: { value: "Revisar bomba" } });
  fireEvent.change(screen.getByLabelText("Equipo o sector"), { target: { value: "Linea 1" } });
  fireEvent.change(screen.getByLabelText("Descripcion tecnica"), { target: { value: "Revisar funcionamiento" } });
}

describe("CreateWorkOrderPage scheduling", () => {
  beforeEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.mocked(getAssignableUsers).mockResolvedValue([]);
    vi.mocked(createWorkOrder).mockResolvedValue(createdOrder);
  });

  it.each(["JEFE", "SUPERVISOR"] as const)("shows schedule inputs immediately for %s", async (role) => {
    const queryClient = renderCreatePage(role);

    expect(await screen.findByText("Supervisor responsable")).toBeInTheDocument();
    expect(screen.getByLabelText("Fecha de inicio")).toBeVisible();
    expect(screen.getByLabelText("Fecha de fin (inclusive)")).toBeVisible();
    expect(screen.getByLabelText("Duración personalizada en días")).toBeVisible();
    queryClient.clear();
  });

  it("submits inclusive dates and duration when a manager schedules an order", async () => {
    const queryClient = renderCreatePage("JEFE");
    await screen.findByText("Supervisor responsable");
    await fillRequiredFields();
    fireEvent.change(screen.getByLabelText("Fecha de inicio"), { target: { value: "2026-03-01" } });
    fireEvent.click(screen.getByRole("button", { name: "3 días" }));
    expect(screen.getByLabelText("Fecha de fin (inclusive)")).toHaveValue("2026-03-03");

    fireEvent.click(screen.getByRole("button", { name: "Crear orden" }));

    await waitFor(() => expect(createWorkOrder).toHaveBeenCalledOnce());
    expect(createWorkOrder).toHaveBeenCalledWith(expect.objectContaining({
      fechaProgramadaInicio: "2026-03-01",
      fechaProgramadaFin: "2026-03-03",
      duracionDias: 3
    }));
    queryClient.clear();
  });

  it("omits all schedule fields when no start date is selected", async () => {
    const queryClient = renderCreatePage("SUPERVISOR");
    await screen.findByText("Supervisor responsable");
    await fillRequiredFields();
    fireEvent.click(screen.getByRole("button", { name: "3 días" }));

    fireEvent.click(screen.getByRole("button", { name: "Crear orden" }));

    await waitFor(() => expect(createWorkOrder).toHaveBeenCalledOnce());
    const payload = vi.mocked(createWorkOrder).mock.calls[0]?.[0];
    expect(payload).not.toHaveProperty("fechaProgramadaInicio");
    expect(payload).not.toHaveProperty("fechaProgramadaFin");
    expect(payload).not.toHaveProperty("duracionDias");
    queryClient.clear();
  });

  it("does not render schedule inputs for technicians", () => {
    const queryClient = renderCreatePage("TECNICO");

    expect(screen.getByRole("heading", { name: "Reportar falla" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Fecha de inicio")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Duración personalizada en días")).not.toBeInTheDocument();
    queryClient.clear();
  });
});
