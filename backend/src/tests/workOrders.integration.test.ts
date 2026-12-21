import jwt from "jsonwebtoken";
import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { Types } from "mongoose";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../app.js";
import { env } from "../config/env.js";
import { User } from "../models/User.js";
import { WorkOrder } from "../models/WorkOrder.js";
import { Notification } from "../models/Notification.js";
import { Counter } from "../models/Counter.js";
import { localStorageDirectory } from "../config/storage.js";

const ids = {
  jefe: new Types.ObjectId(),
  otherJefe: new Types.ObjectId(),
  supervisor: new Types.ObjectId(),
  technician: new Types.ObjectId(),
  otherTechnician: new Types.ObjectId(),
  otherSupervisor: new Types.ObjectId(),
  otherScopeSupervisor: new Types.ObjectId()
};

function token(
  id: Types.ObjectId,
  rol: "JEFE" | "SUPERVISOR" | "TECNICO",
  ownerJefeId: Types.ObjectId = rol === "JEFE" ? id : ids.jefe
): string {
  return jwt.sign({ sub: id.toString(), rol, ownerJefeId: ownerJefeId.toString() }, env.JWT_SECRET);
}

function orderBody(overrides: Record<string, unknown> = {}) {
  return {
    titulo: "Mantenimiento bomba",
    equipoSector: "Linea 1",
    prioridad: "MEDIA",
    descripcion: "Revisar bomba",
    estado: "PREPARACION",
    ownerJefeId: ids.jefe,
    creador: ids.supervisor,
    supervisorResponsable: ids.supervisor,
    tecnicosAsignados: [ids.technician],
    checklist: [{ orden: 1, instruccion: "Aislar energia" }],
    materialesHerramientas: [],
    tiemposEtapa: { preparacionInicio: new Date() },
    ...overrides
  };
}

describe("work orders integration", () => {
  beforeEach(async () => {
    await User.create([
      { _id: ids.jefe, nombre: "Jefe QA", email: "jefe-qa@example.test", passwordHash: "hash", rol: "JEFE", ownerJefeId: ids.jefe },
      { _id: ids.supervisor, nombre: "Supervisor QA", email: "supervisor-qa@example.test", passwordHash: "hash", rol: "SUPERVISOR", ownerJefeId: ids.jefe },
      { _id: ids.otherSupervisor, nombre: "Otro Supervisor", email: "supervisor-2@example.test", passwordHash: "hash", rol: "SUPERVISOR", ownerJefeId: ids.jefe },
      { _id: ids.technician, nombre: "Tecnico QA", email: "tecnico-qa@example.test", passwordHash: "hash", rol: "TECNICO", ownerJefeId: ids.jefe },
      { _id: ids.otherTechnician, nombre: "Otro Tecnico", email: "tecnico-2@example.test", passwordHash: "hash", rol: "TECNICO", ownerJefeId: ids.jefe },
      { _id: ids.otherJefe, nombre: "Otro Jefe", email: "jefe-2@example.test", passwordHash: "hash", rol: "JEFE", ownerJefeId: ids.otherJefe },
      { _id: ids.otherScopeSupervisor, nombre: "Supervisor ajeno", email: "supervisor-foreign@example.test", passwordHash: "hash", rol: "SUPERVISOR", ownerJefeId: ids.otherJefe }
    ]);
  });

  it("allows supervisors to read assigned and unassigned orders", async () => {
    const assigned = await WorkOrder.create({
      ...orderBody(),
      codigo: "OT-2026-9001"
    });
    const unassigned = await WorkOrder.create({
      ...orderBody({
        codigo: "OT-2026-9002",
        supervisorResponsable: undefined,
        tecnicosAsignados: [],
        creador: ids.jefe
      })
    });
    const auth = `Bearer ${token(ids.supervisor, "SUPERVISOR")}`;

    const assignedResponse = await request(app).get(`/api/work-orders/${assigned.id}`).set("Authorization", auth);
    const unassignedResponse = await request(app).get(`/api/work-orders/${unassigned.id}`).set("Authorization", auth);

    expect(assignedResponse.status).toBe(200);
    expect(unassignedResponse.status).toBe(200);
  });

  it("lists JEFE-created orders to all supervisors and only assigned technicians", async () => {
    await WorkOrder.create({
      ...orderBody({
        codigo: "OT-2026-9030",
        creador: ids.jefe,
        supervisorResponsable: undefined,
        tecnicosAsignados: [ids.technician]
      })
    });
    await WorkOrder.create({
      ...orderBody({
        codigo: "OT-2026-9031",
        creador: ids.technician,
        supervisorResponsable: undefined,
        tecnicosAsignados: []
      })
    });

    const supervisorResponse = await request(app)
      .get("/api/work-orders?page=1&limit=100")
      .set("Authorization", `Bearer ${token(ids.otherSupervisor, "SUPERVISOR")}`);
    const assignedTechnicianResponse = await request(app)
      .get("/api/work-orders?page=1&limit=100")
      .set("Authorization", `Bearer ${token(ids.technician, "TECNICO")}`);
    const unassignedTechnicianResponse = await request(app)
      .get("/api/work-orders?page=1&limit=100")
      .set("Authorization", `Bearer ${token(ids.otherTechnician, "TECNICO")}`);

    expect(supervisorResponse.status).toBe(200);
    expect(supervisorResponse.body.items.map((item: { codigo: string }) => item.codigo)).toContain("OT-2026-9030");
    expect(supervisorResponse.body.items.map((item: { codigo: string }) => item.codigo)).toContain("OT-2026-9031");
    expect(assignedTechnicianResponse.body.items.map((item: { codigo: string }) => item.codigo)).toContain("OT-2026-9030");
    expect(assignedTechnicianResponse.body.items.map((item: { codigo: string }) => item.codigo)).toContain("OT-2026-9031");
    expect(unassignedTechnicianResponse.body.items.map((item: { codigo: string }) => item.codigo)).not.toContain("OT-2026-9030");
  });

  it("serves photos only to authenticated users who can access the work order", async () => {
    const filename = `qa-${randomUUID()}.webp`;
    const photoId = new Types.ObjectId();
    const photo = Buffer.from("private photo test");
    await mkdir(localStorageDirectory, { recursive: true });
    await writeFile(`${localStorageDirectory}/${filename}`, photo);
    const order = await WorkOrder.create({
      ...orderBody({ codigo: "OT-2026-9003" }),
      fotos: [{
        _id: photoId,
        url: `/uploads/${filename}`,
        storageKey: filename,
        categoria: "ANTES",
        subidoPor: ids.technician
      }]
    });

    try {
      const photoUrl = `/api/work-orders/${order.id}/photos/${photoId.toString()}`;
      const unauthenticatedResponse = await request(app).get(photoUrl);
      const unauthorizedResponse = await request(app)
        .get(photoUrl)
        .set("Authorization", `Bearer ${token(ids.otherTechnician, "TECNICO")}`);
      const authorizedResponse = await request(app)
        .get(photoUrl)
        .set("Authorization", `Bearer ${token(ids.technician, "TECNICO")}`);
      const legacyStaticResponse = await request(app).get(`/uploads/${filename}`);

      expect(unauthenticatedResponse.status).toBe(401);
      expect(unauthorizedResponse.status).toBe(403);
      expect(authorizedResponse.status).toBe(200);
      expect(authorizedResponse.headers["content-type"]).toBe("image/webp");
      expect(authorizedResponse.headers["cache-control"]).toBe("private, no-store");
      expect(authorizedResponse.body).toEqual(photo);
      expect(legacyStaticResponse.status).toBe(404);
    } finally {
      await unlink(`${localStorageDirectory}/${filename}`);
    }
  });

  it("accepts private LAN origins in development/test CORS", async () => {
    const response = await request(app)
      .options("/api/health")
      .set("Origin", "http://192.168.1.50:5173")
      .set("Access-Control-Request-Method", "GET");

    expect(response.status).toBe(204);
    expect(response.headers["access-control-allow-origin"]).toBe("http://192.168.1.50:5173");
  });

  it.each([
    ["JEFE", ids.jefe],
    ["SUPERVISOR", ids.supervisor]
  ] as const)("allows %s to update fields, assignments, checklist and materials but not state", async (role, userId) => {
    const order = await WorkOrder.create({
      ...orderBody(),
      codigo: `OT-2026-${role === "JEFE" ? "9010" : "9011"}`
    });
    const auth = `Bearer ${token(userId, role)}`;
    const updateResponse = await request(app)
      .patch(`/api/work-orders/${order.id}`)
      .set("Authorization", auth)
      .send({
        titulo: "Titulo actualizado",
        equipoSector: "Linea 2",
        prioridad: "ALTA",
        descripcion: "Descripcion actualizada",
        supervisorResponsable: ids.supervisor.toString(),
        tecnicosAsignados: [ids.technician.toString()],
        checklist: [{ _id: order.checklist[0]?._id.toString(), orden: 1, instruccion: "Verificar bloqueo" }],
        materialesHerramientas: [{
          nombre: "Aceite",
          tipo: "MATERIAL",
          cantidad: 2,
          unidad: "lt",
          condicion: "FALTANTE_COMPRAR",
          estadoCompra: "COMPRADO",
          costoEstimado: 50
        }]
      });

    expect(updateResponse.status).toBe(200);
    const saved = await WorkOrder.findById(order.id).lean();
    expect(saved?.titulo).toBe("Titulo actualizado");
    expect(saved?.supervisorResponsable?.toString()).toBe(ids.supervisor.toString());
    expect(saved?.tecnicosAsignados[0]?.toString()).toBe(ids.technician.toString());
    expect(saved?.checklist[0]?.instruccion).toBe("Verificar bloqueo");
    expect(saved?.materialesHerramientas[0]?.estadoCompra).toBe("COMPRADO");

    const stateResponse = await request(app)
      .patch(`/api/work-orders/${order.id}`)
      .set("Authorization", auth)
      .send({ estado: "TERMINADA" });
    expect(stateResponse.status).toBe(400);
    const unchanged = await WorkOrder.findById(order.id).lean();
    expect(unchanged?.estado).toBe("PREPARACION");
  });

  it("creates an order with checklist and materials persisted", async () => {
    const response = await request(app)
      .post("/api/work-orders")
      .set("Authorization", `Bearer ${token(ids.jefe, "JEFE")}`)
      .send({
        titulo: "OT completa",
        equipoSector: "Compresor",
        prioridad: "URGENTE",
        descripcion: "Diagnostico",
        supervisorResponsable: ids.supervisor.toString(),
        tecnicosAsignados: [ids.technician.toString()],
        checklist: [{ orden: 1, instruccion: "Despresurizar", completado: false }],
        materialesHerramientas: [{
          nombre: "Junta",
          tipo: "MATERIAL",
          cantidad: 1,
          unidad: "u",
          condicion: "FALTANTE_COMPRAR",
          estadoCompra: "PENDIENTE_COMPRA"
        }]
      });

    expect(response.status).toBe(201);
    const saved = await WorkOrder.findById(response.body._id).lean();
    expect(saved?.checklist).toHaveLength(1);
    expect(saved?.materialesHerramientas).toHaveLength(1);
    expect(saved?.materialesHerramientas[0]?.estadoCompra).toBe("PENDIENTE_COMPRA");
    const assignmentNotifications = await Notification.find({ workOrder: saved?._id }).lean();
    expect(assignmentNotifications.map((item) => item.destinatario.toString())).toEqual(
      expect.arrayContaining([ids.supervisor.toString(), ids.technician.toString()])
    );
  });

  it("lists and updates notifications only for the authenticated recipient", async () => {
    const order = await WorkOrder.create({ ...orderBody(), codigo: "OT-2026-9040" });
    const ownNotification = await Notification.create({
      destinatario: ids.technician,
      ownerJefeId: ids.jefe,
      tipo: "ASIGNACION",
      workOrder: order._id,
      titulo: "Asignacion nueva",
      mensaje: "Te asignaron la orden",
      leida: false
    });
    const foreignNotification = await Notification.create({
      destinatario: ids.otherTechnician,
      ownerJefeId: ids.jefe,
      tipo: "ASIGNACION",
      workOrder: order._id,
      titulo: "Otra asignacion",
      mensaje: "Notificacion privada",
      leida: false
    });
    const auth = `Bearer ${token(ids.technician, "TECNICO")}`;

    const listResponse = await request(app).get("/api/notifications").set("Authorization", auth);
    expect(listResponse.status).toBe(200);
    expect(listResponse.body.unreadCount).toBe(1);
    expect(listResponse.body.items).toEqual([
      expect.objectContaining({
        _id: ownNotification.id,
        usuarioDestino: ids.technician.toString(),
        tipo: "ASIGNACION",
        workOrderId: order.id,
        leida: false
      })
    ]);

    const foreignReadResponse = await request(app)
      .patch(`/api/notifications/${foreignNotification.id}/read`)
      .set("Authorization", auth);
    expect(foreignReadResponse.status).toBe(404);
    expect((await Notification.findById(foreignNotification.id))?.leida).toBe(false);

    const readResponse = await request(app)
      .patch(`/api/notifications/${ownNotification.id}/read`)
      .set("Authorization", auth);
    expect(readResponse.status).toBe(200);
    expect(readResponse.body.leida).toBe(true);

    await Notification.create({
      destinatario: ids.technician,
      ownerJefeId: ids.jefe,
      tipo: "SOLICITUD_ESTADO",
      workOrder: order._id,
      titulo: "Solicitud",
      mensaje: "Nueva solicitud",
      leida: false
    });
    const readAllResponse = await request(app).patch("/api/notifications/read-all").set("Authorization", auth);
    expect(readAllResponse.status).toBe(204);
    expect(await Notification.countDocuments({ destinatario: ids.technician, leida: false })).toBe(0);
  });

  it("allows only JEFE direct authorization and records its audit history", async () => {
    const order = await WorkOrder.create({
      ...orderBody({ codigo: "OT-2026-9020" })
    });
    const supervisorResponse = await request(app)
      .post(`/api/work-orders/${order.id}/authorize`)
      .set("Authorization", `Bearer ${token(ids.supervisor, "SUPERVISOR")}`);
    expect(supervisorResponse.status).toBe(403);

    const jefeResponse = await request(app)
      .post(`/api/work-orders/${order.id}/authorize`)
      .set("Authorization", `Bearer ${token(ids.jefe, "JEFE")}`);
    expect(jefeResponse.status).toBe(200);
    expect(jefeResponse.body.estado).toBe("PROCESO");

    const saved = await WorkOrder.findById(order.id).lean();
    expect(saved?.estado).toBe("PROCESO");
    expect(saved?.historialEstados[0]?.solicitadoPor.toString()).toBe(ids.jefe.toString());
    expect(saved?.historialEstados[0]?.resueltoPor.toString()).toBe(ids.jefe.toString());
  });

  it("returns users without password fields to supervisors", async () => {
    const response = await request(app)
      .get("/api/users")
      .set("Authorization", `Bearer ${token(ids.supervisor, "SUPERVISOR")}`);

    expect(response.status).toBe(200);
    expect(response.body.items).toEqual(expect.arrayContaining([
      expect.objectContaining({ _id: ids.technician.toString(), rol: "TECNICO" })
    ]));
    expect(JSON.stringify(response.body)).not.toContain("passwordHash");
  });

  it("isolates users and work orders between two JEFE scopes", async () => {
    const foreignOrder = await WorkOrder.create({
      ...orderBody({
        codigo: "OT-2026-9050",
        ownerJefeId: ids.otherJefe,
        creador: ids.otherScopeSupervisor,
        supervisorResponsable: ids.otherScopeSupervisor,
        tecnicosAsignados: []
      })
    });

    const foreignList = await request(app)
      .get("/api/work-orders?page=1&limit=100")
      .set("Authorization", `Bearer ${token(ids.jefe, "JEFE")}`);
    const foreignRead = await request(app)
      .get(`/api/work-orders/${foreignOrder.id}`)
      .set("Authorization", `Bearer ${token(ids.jefe, "JEFE")}`);
    const foreignUpdate = await request(app)
      .patch(`/api/work-orders/${foreignOrder.id}`)
      .set("Authorization", `Bearer ${token(ids.jefe, "JEFE")}`)
      .send({ titulo: "Intento de edicion cruzada" });
    const ownTeam = await request(app)
      .get("/api/users")
      .set("Authorization", `Bearer ${token(ids.jefe, "JEFE")}`);
    const foreignTeam = await request(app)
      .get("/api/users")
      .set("Authorization", `Bearer ${token(ids.otherJefe, "JEFE")}`);

    expect(foreignList.body.items).toHaveLength(0);
    expect(foreignRead.status).toBe(404);
    expect(foreignUpdate.status).toBe(404);
    expect((await WorkOrder.findById(foreignOrder.id).lean())?.titulo).toBe("Mantenimiento bomba");
    expect(ownTeam.body.items.map((user: { _id: string }) => user._id)).not.toContain(ids.otherScopeSupervisor.toString());
    expect(foreignTeam.body.items.map((user: { _id: string }) => user._id)).toContain(ids.otherScopeSupervisor.toString());
  });

  it("partitions correlatives by JEFE scope and rejects cross-scope assignments", async () => {
    const payload = {
      titulo: "OT aislada",
      equipoSector: "Linea 1",
      prioridad: "MEDIA",
      descripcion: "Verificar aislamiento",
      tecnicosAsignados: [],
      checklist: [],
      materialesHerramientas: []
    };
    const firstScopeOrder = await request(app)
      .post("/api/work-orders")
      .set("Authorization", `Bearer ${token(ids.jefe, "JEFE")}`)
      .send(payload);
    const secondScopeOrder = await request(app)
      .post("/api/work-orders")
      .set("Authorization", `Bearer ${token(ids.otherJefe, "JEFE")}`)
      .send(payload);
    const crossScopeAssignment = await request(app)
      .post("/api/work-orders")
      .set("Authorization", `Bearer ${token(ids.jefe, "JEFE")}`)
      .send({ ...payload, supervisorResponsable: ids.otherScopeSupervisor.toString() });

    expect(firstScopeOrder.status).toBe(201);
    expect(secondScopeOrder.status).toBe(201);
    expect(firstScopeOrder.body.codigo).toMatch(/^OT-\d{4}-0001$/);
    expect(secondScopeOrder.body.codigo).toBe(firstScopeOrder.body.codigo);
    expect(crossScopeAssignment.status).toBe(400);
    expect(await Counter.countDocuments({ ownerJefeId: ids.jefe })).toBe(1);
    expect(await Counter.countDocuments({ ownerJefeId: ids.otherJefe })).toBe(1);
  });

  it("creates users only for JEFE, normalizes email, and keeps hashes out of responses", async () => {
    const password = `${randomUUID()}${randomUUID()}`;
    const body = {
      nombre: "Nuevo Técnico",
      email: "  NUEVO-TECNICO@EXAMPLE.TEST  ",
      password,
      rol: "TECNICO"
    };
    const noToken = await request(app).post("/api/users").send(body);
    const supervisor = await request(app)
      .post("/api/users")
      .set("Authorization", `Bearer ${token(ids.supervisor, "SUPERVISOR")}`)
      .send(body);
    const jefeCreationAttempt = await request(app)
      .post("/api/users")
      .set("Authorization", `Bearer ${token(ids.jefe, "JEFE")}`)
      .send({ ...body, email: "new-chief@example.test", rol: "JEFE" });
    const created = await request(app)
      .post("/api/users")
      .set("Authorization", `Bearer ${token(ids.jefe, "JEFE")}`)
      .send(body);

    expect(noToken.status).toBe(401);
    expect(supervisor.status).toBe(403);
    expect(jefeCreationAttempt.status).toBe(400);
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      nombre: "Nuevo Técnico",
      email: "nuevo-tecnico@example.test",
      rol: "TECNICO",
      activo: true
    });
    expect(JSON.stringify(created.body)).not.toContain("passwordHash");
    expect((await User.findById(created.body.id).lean())?.ownerJefeId.toString()).toBe(ids.jefe.toString());
    const duplicateNormalizedEmail = await request(app)
      .post("/api/users")
      .set("Authorization", `Bearer ${token(ids.jefe, "JEFE")}`)
      .send({ ...body, email: "nuevo-tecnico@example.test" });
    expect(duplicateNormalizedEmail.status).toBe(409);

    const createdSupervisor = await request(app)
      .post("/api/users")
      .set("Authorization", `Bearer ${token(ids.jefe, "JEFE")}`)
      .send({ ...body, email: "new-supervisor@example.test", rol: "SUPERVISOR" });
    expect(createdSupervisor.status).toBe(201);
    expect(createdSupervisor.body.rol).toBe("SUPERVISOR");

    const login = await request(app)
      .post("/api/auth/login")
      .send({ email: "nuevo-tecnico@example.test", password });
    expect(login.status).toBe(200);
    expect(JSON.stringify(login.body)).not.toContain("passwordHash");
  });

  it("maps duplicate-key races during user creation to 409", async () => {
    const duplicateError = Object.assign(new Error("duplicate key"), { code: 11000 });
    const createSpy = vi.spyOn(User, "create").mockRejectedValueOnce(duplicateError);

    try {
      const response = await request(app)
        .post("/api/users")
        .set("Authorization", `Bearer ${token(ids.jefe, "JEFE")}`)
        .send({
          nombre: "Nuevo Técnico",
          email: "race@example.test",
          password: `${randomUUID()}${randomUUID()}`,
          rol: "TECNICO"
        });

      expect(response.status).toBe(409);
    } finally {
      createSpy.mockRestore();
    }
  });
});
