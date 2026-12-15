import { createServer } from "node:http";
import cors from "cors";
import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createCorsOptions } from "../config/cors.js";
import { envSchema } from "../config/env.js";
import { errorMiddleware } from "../middlewares/error.middleware.js";
import { ObjectStorageProvider } from "../services/storage/ObjectStorageProvider.js";

const baseEnvironment = {
  MONGODB_URI: "mongodb://localhost:27017/mtto-tests",
  JWT_SECRET: "test-jwt-secret-with-at-least-thirty-two-characters"
};

function createCorsTestApp(nodeEnvironment: "development" | "test" | "production", allowedOrigins: string[]) {
  const testApp = express();
  testApp.use(cors(createCorsOptions(nodeEnvironment, allowedOrigins)));
  testApp.get("/health", (_request, response) => response.json({ status: "ok" }));
  testApp.use(errorMiddleware);
  return testApp;
}

describe("production CORS configuration", () => {
  const productionApp = createCorsTestApp("production", ["https://frontend.example.com"]);

  it("allows requests without Origin and exact allowlisted origins", async () => {
    const healthcheck = await request(productionApp).get("/health");
    const browserRequest = await request(productionApp)
      .get("/health")
      .set("Origin", "https://frontend.example.com");

    expect(healthcheck.status).toBe(200);
    expect(browserRequest.status).toBe(200);
    expect(browserRequest.headers["access-control-allow-origin"]).toBe("https://frontend.example.com");
  });

  it("rejects unlisted origins with a clean forbidden response", async () => {
    const response = await request(productionApp)
      .get("/health")
      .set("Origin", "https://untrusted.example.com");

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ message: "Origen no permitido" });
    expect(JSON.stringify(response.body)).not.toContain("stack");
  });

  it("keeps local and private LAN origins available outside production", async () => {
    const developmentApp = createCorsTestApp("development", []);
    const response = await request(developmentApp)
      .get("/health")
      .set("Origin", "http://192.168.1.25:5173");

    expect(response.status).toBe(200);
    expect(response.headers["access-control-allow-origin"]).toBe("http://192.168.1.25:5173");
  });

  it("requires a valid production allowlist and object-storage configuration only when selected", () => {
    const localConfiguration = envSchema.safeParse({
      ...baseEnvironment,
      NODE_ENV: "test",
      STORAGE_PROVIDER: "local",
      OBJECT_STORAGE_ENDPOINT: "",
      OBJECT_STORAGE_BUCKET: "",
      OBJECT_STORAGE_ACCESS_KEY: "",
      OBJECT_STORAGE_SECRET_KEY: ""
    });
    const incompleteObjectConfiguration = envSchema.safeParse({
      ...baseEnvironment,
      NODE_ENV: "test",
      STORAGE_PROVIDER: "object"
    });
    const invalidProductionCors = envSchema.safeParse({
      ...baseEnvironment,
      NODE_ENV: "production",
      CORS_ORIGINS: "https://frontend.example.com/path"
    });
    const validProductionCors = envSchema.safeParse({
      ...baseEnvironment,
      NODE_ENV: "production",
      CORS_ORIGINS: " https://frontend.example.com,https://admin.example.com "
    });
    const completeObjectConfiguration = envSchema.safeParse({
      ...baseEnvironment,
      NODE_ENV: "test",
      STORAGE_PROVIDER: "object",
      OBJECT_STORAGE_ENDPOINT: "https://objects.example.com",
      OBJECT_STORAGE_BUCKET: "work-order-photos",
      OBJECT_STORAGE_ACCESS_KEY: "test-access-key",
      OBJECT_STORAGE_SECRET_KEY: "test-secret-key",
      OBJECT_STORAGE_REGION: ""
    });

    expect(localConfiguration.success).toBe(true);
    expect(incompleteObjectConfiguration.success).toBe(false);
    if (!incompleteObjectConfiguration.success) {
      expect(incompleteObjectConfiguration.error.issues.map((issue) => issue.path.join("."))).toEqual([
        "OBJECT_STORAGE_ENDPOINT",
        "OBJECT_STORAGE_BUCKET",
        "OBJECT_STORAGE_ACCESS_KEY",
        "OBJECT_STORAGE_SECRET_KEY"
      ]);
    }
    expect(invalidProductionCors.success).toBe(false);
    expect(validProductionCors.success).toBe(true);
    if (validProductionCors.success) {
      expect(validProductionCors.data.CORS_ORIGINS).toEqual([
        "https://frontend.example.com",
        "https://admin.example.com"
      ]);
    }
    expect(completeObjectConfiguration.success).toBe(true);
    if (completeObjectConfiguration.success) {
      expect(completeObjectConfiguration.data.OBJECT_STORAGE_REGION).toBe("auto");
    }
  });
});

describe("S3-compatible object storage provider", () => {
  it("stores, retrieves, and deletes private objects through the S3 API", async () => {
    const requests: string[] = [];
    const image = Buffer.from("private webp bytes");
    const server = createServer((incoming, response) => {
      requests.push(`${incoming.method} ${incoming.url}`);
      if (incoming.method === "PUT") {
        incoming.on("end", () => response.writeHead(200).end());
        incoming.resume();
        return;
      }
      if (incoming.method === "GET") {
        response.writeHead(200, {
          "Content-Type": "image/webp",
          "Content-Length": image.length
        });
        response.end(image);
        return;
      }
      response.writeHead(204).end();
    });

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("Unable to start S3 test server");

      const provider = new ObjectStorageProvider({
        endpoint: `http://127.0.0.1:${address.port}`,
        bucket: "private-photos",
        accessKey: "test-access-key",
        secretKey: "test-secret-key",
        region: "auto",
        publicFileBaseUrl: "/uploads"
      });

      const stored = await provider.store({
        buffer: image,
        mimeType: "image/webp",
        originalName: "photo.webp"
      });
      const retrieved = await provider.retrieve(stored.relativePath);
      await provider.delete(stored.relativePath);

      expect(stored.url).toBe(`/uploads/${stored.relativePath}`);
      expect(retrieved).toEqual({ buffer: image, mimeType: "image/webp" });
      expect(requests).toHaveLength(3);
      expect(requests.map((entry) => entry.split(" ")[0])).toEqual(["PUT", "GET", "DELETE"]);
      expect(requests.every((entry) => entry.includes(`/private-photos/${stored.relativePath}`))).toBe(true);
      expect(await provider.retrieve("../outside.webp")).toBeNull();
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      });
    }
  });
});
