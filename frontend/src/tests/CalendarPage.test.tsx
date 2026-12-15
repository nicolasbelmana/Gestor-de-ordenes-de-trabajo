import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { listCalendarWorkOrders } from "../api/workOrders";
import { CalendarPage } from "../pages/CalendarPage";
import type { WorkOrderContract } from "../types/contracts";

vi.mock("../api/workOrders", () => ({
  listCalendarWorkOrders: vi.fn()
}));

function scheduledOrder(start: string): WorkOrderContract {
  return {
    _id: "507f1f77bcf86cd799439011",
    codigo: "OT-2026-2050",
    titulo: "Inspección de bomba",
    equipoSector: "Linea 1",
    prioridad: "MEDIA",
    descripcion: "Revisar el equipo",
    estado: "PROCESO",
    fechaProgramadaInicio: `${start}T00:00:00.000Z`,
    fechaProgramadaFin: `${start}T00:00:00.000Z`,
    duracionDias: 1,
    googleCalendarSyncEstado: "no_configurado",
    creador: "507f1f77bcf86cd799439012",
    tecnicosAsignados: [],
    checklist: [],
    materialesHerramientas: [],
    tiemposEtapa: { preparacionInicio: `${start}T00:00:00.000Z` }
  };
}

function renderCalendar(): QueryClient {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter
        initialEntries={["/calendar"]}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <Routes>
          <Route path="/calendar" element={<CalendarPage />} />
          <Route path="/orders/:id" element={<p>Detalle de OT abierto</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
  return queryClient;
}

function currentMonthStart(): string {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}-03`;
}

describe("CalendarPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders scheduled work orders and opens their detail route", async () => {
    vi.mocked(listCalendarWorkOrders).mockResolvedValue({ items: [scheduledOrder(currentMonthStart())], total: 1 });
    const queryClient = renderCalendar();

    const orderLink = await screen.findByRole("link", { name: "OT-2026-2050" });
    expect(orderLink).toHaveAttribute("href", "/orders/507f1f77bcf86cd799439011");
    fireEvent.click(orderLink);
    expect(await screen.findByText("Detalle de OT abierto")).toBeInTheDocument();
    queryClient.clear();
  });

  it("requests a new date range when navigating to another month", async () => {
    vi.mocked(listCalendarWorkOrders).mockResolvedValue({ items: [], total: 0 });
    const queryClient = renderCalendar();
    await screen.findByText(/No hay órdenes programadas/);
    const initialRequest = vi.mocked(listCalendarWorkOrders).mock.calls[0]?.[0];

    fireEvent.click(screen.getByRole("button", { name: "Mes siguiente" }));
    await waitFor(() => expect(listCalendarWorkOrders).toHaveBeenCalledTimes(2));
    const nextMonthRequest = vi.mocked(listCalendarWorkOrders).mock.calls[1]?.[0];

    expect(nextMonthRequest?.fechaDesde).not.toBe(initialRequest?.fechaDesde);
    queryClient.clear();
  });
});
