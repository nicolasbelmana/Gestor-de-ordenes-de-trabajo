import jwt from "jsonwebtoken";
import { Types } from "mongoose";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../app.js";
import { env } from "../config/env.js";
import { calendarService } from "../services/calendarService.js";
import { Notification } from "../models/Notification.js";
import { User } from "../models/User.js";
import { WorkOrder } from "../models/WorkOrder.js";

const supervisorId = new Types.ObjectId();
const jefeId = new Types.ObjectId();

function supervisorToken(): string {
  return jwt.sign({
    sub: supervisorId.toString(),
    rol: "SUPERVISOR",
    ownerJefeId: jefeId.toString()
  }, env.JWT_SECRET);
}

function createPayload(schedule: Record<string, unknown> = {}) {
  return {
    titulo: "Inspección de bomba",
    equipoSector: "Linea 1",
    prioridad: "MEDIA",
    descripcion: "Revisar el equipo",
    supervisorResponsable: supervisorId.toString(),
    tecnicosAsignados: [],
    checklist: [],
    materialesHerramientas: [],
    ...schedule
  };
}

describe("work-order scheduling API", () => {
  beforeEach(async () => {
    await User.create({
      _id: jefeId,
      nombre: "Jefe QA",
      email: "calendar-jefe@example.test",
      passwordHash: "hash",
      rol: "JEFE",
      ownerJefeId: jefeId
    });
    await User.create({
      _id: supervisorId,
      nombre: "Supervisor QA",
      email: "calendar-supervisor@example.test",
      passwordHash: "hash",
      rol: "SUPERVISOR",
      ownerJefeId: jefeId
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ["one day", "2026-06-03", 1, "2026-06-03"],
    ["multiple days", "2026-06-03", 5, "2026-06-07"]
  ])("creates a scheduled work order for %s", async (_label, start, duration, end) => {
    vi.spyOn(calendarService, "syncWorkOrder").mockResolvedValue({ estado: "no_configurado" });
    const response = await request(app)
      .post("/api/work-orders")
      .set("Authorization", `Bearer ${supervisorToken()}`)
      .send(createPayload({ fechaProgramadaInicio: start, duracionDias: duration }));

    expect(response.status).toBe(201);
    expect(response.body.fechaProgramadaInicio).toBe(`${start}T00:00:00.000Z`);
    expect(response.body.fechaProgramadaFin).toBe(`${end}T00:00:00.000Z`);
    expect(response.body.duracionDias).toBe(duration);
    expect(response.body.googleCalendarSyncEstado).toBe("no_configurado");
    const saved = await WorkOrder.findById(response.body._id).lean();
    expect(saved?.duracionDias).toBe(duration);
    expect(await Notification.countDocuments({ workOrder: saved?._id })).toBeGreaterThan(0);
  });

  it("derives an inclusive duration when an explicit start and end date are sent", async () => {
    vi.spyOn(calendarService, "syncWorkOrder").mockResolvedValue({ estado: "no_configurado" });
    const response = await request(app)
      .post("/api/work-orders")
      .set("Authorization", `Bearer ${supervisorToken()}`)
      .send(createPayload({
        fechaProgramadaInicio: "2026-06-03",
        fechaProgramadaFin: "2026-06-05"
      }));

    expect(response.status).toBe(201);
    expect(response.body.duracionDias).toBe(3);
    expect(response.body.fechaProgramadaFin).toBe("2026-06-05T00:00:00.000Z");
  });

  it.each([
    ["end before start", { fechaProgramadaInicio: "2026-06-05", fechaProgramadaFin: "2026-06-04" }],
    ["more than 365 days", { fechaProgramadaInicio: "2026-01-01", duracionDias: 366 }],
    ["inconsistent duration", { fechaProgramadaInicio: "2026-06-01", fechaProgramadaFin: "2026-06-03", duracionDias: 2 }],
    ["invalid calendar date", { fechaProgramadaInicio: "2026-02-31", duracionDias: 1 }]
  ])("rejects %s without creating the work order", async (_label, schedule) => {
    const sync = vi.spyOn(calendarService, "syncWorkOrder");
    const response = await request(app)
      .post("/api/work-orders")
      .set("Authorization", `Bearer ${supervisorToken()}`)
      .send(createPayload(schedule));

    expect(response.status).toBe(400);
    expect(await WorkOrder.countDocuments()).toBe(0);
    expect(sync).not.toHaveBeenCalled();
  });

  it("updates and clears a schedule while updating or deleting its mirrored event", async () => {
    const order = await WorkOrder.create({
      codigo: "OT-2026-2060",
      ownerJefeId: jefeId,
      titulo: "Inspección de bomba",
      equipoSector: "Linea 1",
      prioridad: "MEDIA",
      descripcion: "Revisar el equipo",
      estado: "PREPARACION",
      creador: supervisorId,
      supervisorResponsable: supervisorId,
      tecnicosAsignados: [],
      checklist: [],
      materialesHerramientas: [],
      fechaProgramadaInicio: new Date("2026-06-01T00:00:00.000Z"),
      fechaProgramadaFin: new Date("2026-06-01T00:00:00.000Z"),
      duracionDias: 1,
      googleCalendarEventId: "google-event-old",
      tiemposEtapa: { preparacionInicio: new Date() }
    });
    const sync = vi.spyOn(calendarService, "syncWorkOrder")
      .mockResolvedValueOnce({ estado: "sincronizado", googleCalendarEventId: "google-event-updated" })
      .mockResolvedValueOnce({ estado: "sincronizado" });

    const updateResponse = await request(app)
      .patch(`/api/work-orders/${order.id}`)
      .set("Authorization", `Bearer ${supervisorToken()}`)
      .send({ fechaProgramadaInicio: "2026-06-10", duracionDias: 3 });
    const clearResponse = await request(app)
      .patch(`/api/work-orders/${order.id}`)
      .set("Authorization", `Bearer ${supervisorToken()}`)
      .send({ fechaProgramadaInicio: null, fechaProgramadaFin: null, duracionDias: null });
    const saved = await WorkOrder.findById(order.id).lean();

    expect(updateResponse.status).toBe(200);
    expect(updateResponse.body.fechaProgramadaFin).toBe("2026-06-12T00:00:00.000Z");
    expect(updateResponse.body.googleCalendarEventId).toBe("google-event-updated");
    expect(clearResponse.status).toBe(200);
    expect(clearResponse.body.fechaProgramadaInicio).toBeUndefined();
    expect(clearResponse.body.googleCalendarEventId).toBeUndefined();
    expect(saved?.fechaProgramadaInicio).toBeUndefined();
    expect(saved?.googleCalendarEventId).toBeUndefined();
    expect(sync).toHaveBeenCalledTimes(2);
    expect(sync.mock.calls[0]?.[0].googleCalendarEventId).toBe("google-event-old");
    expect(sync.mock.calls[1]?.[0].googleCalendarEventId).toBe("google-event-updated");
    expect(sync.mock.calls[1]?.[0].fechaProgramadaInicio).toBeUndefined();
  });

  it("keeps the work order persisted if the calendar synchronizer rejects", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(calendarService, "syncWorkOrder").mockRejectedValue(new Error("network unavailable"));

    const response = await request(app)
      .post("/api/work-orders")
      .set("Authorization", `Bearer ${supervisorToken()}`)
      .send(createPayload({ fechaProgramadaInicio: "2026-06-03", duracionDias: 1 }));
    const saved = await WorkOrder.findById(response.body._id).lean();

    expect(response.status).toBe(201);
    expect(saved).not.toBeNull();
    expect(saved?.googleCalendarSyncEstado).toBe("error");
    expect(saved?.googleCalendarError).toBe("No se pudo sincronizar con Google Calendar");
  });

  it("filters scheduled orders by inclusive overlap with a requested calendar range", async () => {
    await WorkOrder.create([
      {
        codigo: "OT-2026-2062",
        ownerJefeId: jefeId,
        titulo: "Cruza el rango",
        equipoSector: "Linea 1",
        prioridad: "MEDIA",
        descripcion: "Revisar el equipo",
        estado: "PREPARACION",
        creador: supervisorId,
        tecnicosAsignados: [],
        checklist: [],
        materialesHerramientas: [],
        fechaProgramadaInicio: new Date("2026-06-01T00:00:00.000Z"),
        fechaProgramadaFin: new Date("2026-06-03T00:00:00.000Z"),
        duracionDias: 3,
        tiemposEtapa: { preparacionInicio: new Date() }
      },
      {
        codigo: "OT-2026-2063",
        ownerJefeId: jefeId,
        titulo: "Fuera del rango",
        equipoSector: "Linea 1",
        prioridad: "MEDIA",
        descripcion: "Revisar el equipo",
        estado: "PREPARACION",
        creador: supervisorId,
        tecnicosAsignados: [],
        checklist: [],
        materialesHerramientas: [],
        fechaProgramadaInicio: new Date("2026-06-10T00:00:00.000Z"),
        fechaProgramadaFin: new Date("2026-06-12T00:00:00.000Z"),
        duracionDias: 3,
        tiemposEtapa: { preparacionInicio: new Date() }
      }
    ]);

    const response = await request(app)
      .get("/api/work-orders?limit=100&fechaDesde=2026-06-03&fechaHasta=2026-06-05")
      .set("Authorization", `Bearer ${supervisorToken()}`);

    expect(response.status).toBe(200);
    expect(response.body.items.map((item: { codigo: string }) => item.codigo)).toEqual(["OT-2026-2062"]);
  });

  it("does not allow technicians to update schedule fields through general editing", async () => {
    const technicianId = new Types.ObjectId();
    await User.create({
      _id: technicianId,
      nombre: "Técnico QA",
      email: "calendar-technician@example.test",
      passwordHash: "hash",
      rol: "TECNICO",
      ownerJefeId: jefeId
    });
    const order = await WorkOrder.create({
      codigo: "OT-2026-2061",
      ownerJefeId: jefeId,
      titulo: "OT asignada",
      equipoSector: "Linea 1",
      prioridad: "MEDIA",
      descripcion: "Revisar el equipo",
      estado: "PREPARACION",
      creador: technicianId,
      tecnicosAsignados: [technicianId],
      checklist: [],
      materialesHerramientas: [],
      tiemposEtapa: { preparacionInicio: new Date() }
    });

    const response = await request(app)
      .patch(`/api/work-orders/${order.id}`)
      .set("Authorization", `Bearer ${jwt.sign({ sub: technicianId.toString(), rol: "TECNICO" }, env.JWT_SECRET)}`)
      .send({ fechaProgramadaInicio: "2026-06-03", duracionDias: 1 });

    expect(response.status).toBe(403);
    expect((await WorkOrder.findById(order.id).lean())?.fechaProgramadaInicio).toBeUndefined();
  });

  it("does not allow technicians to schedule orders while reporting a failure", async () => {
    const technicianId = new Types.ObjectId();
    await User.create({
      _id: technicianId,
      nombre: "Técnico reportante",
      email: "calendar-reporter@example.test",
      passwordHash: "hash",
      rol: "TECNICO",
      ownerJefeId: jefeId
    });
    const response = await request(app)
      .post("/api/work-orders")
      .set("Authorization", `Bearer ${jwt.sign({ sub: technicianId.toString(), rol: "TECNICO" }, env.JWT_SECRET)}`)
      .send(createPayload({ fechaProgramadaInicio: "2026-06-03", duracionDias: 1 }));

    expect(response.status).toBe(403);
    expect(await WorkOrder.countDocuments()).toBe(0);
  });
});
