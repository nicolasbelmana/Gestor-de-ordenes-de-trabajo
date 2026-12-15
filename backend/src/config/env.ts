import "dotenv/config";
import { z } from "zod";

const corsOriginSchema = z.string().url().refine((value) => {
  const parsed = new URL(value);
  return (parsed.protocol === "http:" || parsed.protocol === "https:")
    && parsed.origin === value
    && !parsed.username
    && !parsed.password;
}, "Debe ser un origen HTTP(S) sin ruta ni credenciales");

export const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(3000),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  MONGODB_URI: z.string().min(1),
  JWT_SECRET: z.string().min(32),
  JWT_EXPIRES_IN: z.string().default("8h"),
  CORS_ORIGINS: z.string().default("").transform((value) => value.split(",").map((origin) => origin.trim()).filter(Boolean)),
  STORAGE_PROVIDER: z.enum(["local", "object"]).default("local"),
  LOCAL_STORAGE_ROOT: z.string().default("./storage"),
  PUBLIC_FILE_BASE_URL: z.string().default("/uploads"),
  OBJECT_STORAGE_ENDPOINT: z.preprocess(
    (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
    z.string().url().optional()
  ),
  OBJECT_STORAGE_BUCKET: z.string().optional(),
  OBJECT_STORAGE_ACCESS_KEY: z.string().optional(),
  OBJECT_STORAGE_SECRET_KEY: z.string().optional(),
  OBJECT_STORAGE_REGION: z.preprocess(
    (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
    z.string().default("auto")
  ),
  GOOGLE_CALENDAR_ID: z.preprocess(
    (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
    z.string().optional()
  ),
  GOOGLE_SERVICE_ACCOUNT_EMAIL: z.preprocess(
    (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
    z.string().optional()
  ),
  GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: z.preprocess(
    (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
    z.string().optional()
  )
}).superRefine((value, context) => {
  value.CORS_ORIGINS.forEach((origin, index) => {
    const result = corsOriginSchema.safeParse(origin);
    if (!result.success) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["CORS_ORIGINS", index],
        message: result.error.issues[0]?.message ?? "Origen CORS no válido"
      });
    }
  });

  if (value.NODE_ENV === "production" && value.CORS_ORIGINS.length === 0) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["CORS_ORIGINS"],
      message: "Configura al menos un origen permitido en producción"
    });
  }

  if (value.STORAGE_PROVIDER === "object") {
    for (const key of [
      "OBJECT_STORAGE_ENDPOINT",
      "OBJECT_STORAGE_BUCKET",
      "OBJECT_STORAGE_ACCESS_KEY",
      "OBJECT_STORAGE_SECRET_KEY"
    ] as const) {
      if (!value[key]?.trim()) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: [key],
          message: `Es obligatorio cuando STORAGE_PROVIDER=object`
        });
      }
    }
    if (value.OBJECT_STORAGE_ENDPOINT) {
      const endpoint = new URL(value.OBJECT_STORAGE_ENDPOINT);
      if ((endpoint.protocol !== "http:" && endpoint.protocol !== "https:")
        || endpoint.username
        || endpoint.password) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["OBJECT_STORAGE_ENDPOINT"],
          message: "El endpoint debe usar HTTP(S) y no incluir credenciales"
        });
      }
    }
  }
});

export type Environment = z.infer<typeof envSchema>;

export function parseEnvironment(environment: NodeJS.ProcessEnv): Environment {
  return envSchema.parse(environment);
}

export const env = parseEnvironment(process.env);
