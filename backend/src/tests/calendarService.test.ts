import { generateKeyPairSync } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createCalendarService } from "../services/calendarService.js";

interface FetchCall {
  url: string;
  init?: RequestInit;
}

function createMockFetcher(responses: Response[]): { fetcher: typeof fetch; calls: FetchCall[] } {
  const calls: FetchCall[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    calls.push({ url, ...(init ? { init } : {}) });
    const response = responses.shift();
    if (!response) throw new Error("No response was queued for the mocked fetch");
    return response;
  };
  return { fetcher, calls };
}

function configuredCalendar(fetcher: typeof fetch) {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  return createCalendarService({
    calendarId: "maintenance@example.test",
    serviceAccountEmail: "calendar-service@example.test",
    privateKey: privateKey.export({ type: "pkcs8", format: "pem" }).toString()
  }, fetcher);
}

const scheduledInput = {
  workOrderId: "507f1f77bcf86cd799439011",
  codigo: "OT-2026-2070",
  titulo: "Mantenimiento de bomba",
  descripcion: "Inspección programada",
  fechaProgramadaInicio: new Date("2026-06-01T00:00:00.000Z"),
  fechaProgramadaFin: new Date("2026-06-03T00:00:00.000Z")
};

describe("Google Calendar service", () => {
  afterEach(() => vi.restoreAllMocks());

  it("is a no-op without all service account settings", async () => {
    const { fetcher, calls } = createMockFetcher([]);
    const service = createCalendarService({ calendarId: "calendar-id" }, fetcher);

    const result = await service.syncWorkOrder({ ...scheduledInput, googleCalendarEventId: "existing-event" });

    expect(result).toEqual({ estado: "no_configurado", googleCalendarEventId: "existing-event" });
    expect(calls).toHaveLength(0);
  });

  it("creates, updates, and deletes all-day events with an exclusive Google end date", async () => {
    const { fetcher, calls } = createMockFetcher([
      new Response(JSON.stringify({ access_token: "mock-access-token", expires_in: 3600 }), { status: 200 }),
      new Response(JSON.stringify({ id: "google-event-1" }), { status: 200 }),
      new Response(JSON.stringify({ id: "google-event-1" }), { status: 200 }),
      new Response(null, { status: 204 })
    ]);
    const service = configuredCalendar(fetcher);

    const created = await service.syncWorkOrder(scheduledInput);
    const updated = await service.syncWorkOrder({
      ...scheduledInput,
      fechaProgramadaInicio: new Date("2026-06-10T00:00:00.000Z"),
      fechaProgramadaFin: new Date("2026-06-12T00:00:00.000Z"),
      ...(created.googleCalendarEventId ? { googleCalendarEventId: created.googleCalendarEventId } : {})
    });
    const deleted = await service.syncWorkOrder({
      workOrderId: scheduledInput.workOrderId,
      codigo: scheduledInput.codigo,
      titulo: scheduledInput.titulo,
      descripcion: scheduledInput.descripcion,
      ...(updated.googleCalendarEventId ? { googleCalendarEventId: updated.googleCalendarEventId } : {})
    });

    const createdBody = JSON.parse(String(calls[1]?.init?.body)) as {
      start: { date: string };
      end: { date: string };
    };
    const updatedBody = JSON.parse(String(calls[2]?.init?.body)) as {
      start: { date: string };
      end: { date: string };
    };

    expect(created).toEqual({ estado: "sincronizado", googleCalendarEventId: "google-event-1" });
    expect(createdBody.start.date).toBe("2026-06-01");
    expect(createdBody.end.date).toBe("2026-06-04");
    expect(updated).toEqual({ estado: "sincronizado", googleCalendarEventId: "google-event-1" });
    expect(calls[2]?.init?.method).toBe("PUT");
    expect(updatedBody.start.date).toBe("2026-06-10");
    expect(updatedBody.end.date).toBe("2026-06-13");
    expect(deleted).toEqual({ estado: "sincronizado" });
    expect(calls[3]?.init?.method).toBe("DELETE");
  });

  it("returns an error state instead of throwing when Google's token endpoint fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { fetcher } = createMockFetcher([new Response(null, { status: 503 })]);
    const service = configuredCalendar(fetcher);

    const result = await service.syncWorkOrder(scheduledInput);

    expect(result.estado).toBe("error");
    expect(result.error).toBe("No se pudo sincronizar con Google Calendar");
  });
});
