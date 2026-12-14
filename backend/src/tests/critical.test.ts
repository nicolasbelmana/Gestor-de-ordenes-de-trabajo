import request from "supertest";
import { describe, expect, it } from "vitest";
import { app } from "../app.js";
import { rejectApprovalSchema } from "../schemas/approval.schema.js";
import { updateWorkOrderSchema } from "../schemas/workOrderUpdate.schema.js";
import { requireRoles } from "../middlewares/rbac.middleware.js";
import { ApiError } from "../utils/ApiError.js";

describe("pruebas criticas de API y seguridad", () => {
  it("responde health sin autenticacion", async () => {
    const response = await request(app).get("/api/health");
    expect(response.status).toBe(200);
    expect(response.body.status).toBe("ok");
  });

  it("bloquea la bandeja de aprobaciones sin token", async () => {
    const response = await request(app).get("/api/approvals/pending");
    expect(response.status).toBe(401);
  });

  it("rechaza un intento de editar el estado desde el DTO general", () => {
    const result = updateWorkOrderSchema.safeParse({
      titulo: "Cambio permitido",
      estado: "TERMINADA"
    });
    expect(result.success).toBe(false);
  });

  it("exige observacion no vacia al rechazar", () => {
    expect(rejectApprovalSchema.safeParse({ observacion: "   " }).success).toBe(false);
    expect(rejectApprovalSchema.safeParse({ observacion: "Falta validar seguridad" }).success).toBe(true);
  });

  it("RBAC niega acceso al rol incorrecto", () => {
    const middleware = requireRoles("JEFE");
    let thrown: unknown;
    try {
      middleware(
        { user: { id: "507f1f77bcf86cd799439011", rol: "TECNICO" } } as never,
        {} as never,
        () => undefined
      );
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(ApiError);
    expect((thrown as ApiError).statusCode).toBe(403);
  });
});
