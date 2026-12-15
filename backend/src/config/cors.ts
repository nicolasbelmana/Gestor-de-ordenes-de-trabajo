import type { CorsOptions } from "cors";
import { ApiError } from "../utils/ApiError.js";

function isDevelopmentOrigin(origin: string): boolean {
  const isLocalOrigin = /^http:\/\/localhost(:\d+)?$/.test(origin)
    || /^http:\/\/127\.0\.0\.1(:\d+)?$/.test(origin);
  const isPrivateNetworkOrigin = /^http:\/\/(192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3})(:\d+)?$/.test(origin);

  return isLocalOrigin || isPrivateNetworkOrigin;
}

export function createCorsOptions(
  nodeEnvironment: "development" | "test" | "production",
  allowedOrigins: readonly string[]
): CorsOptions {
  return {
    origin: (origin, callback) => {
      if (!origin || (nodeEnvironment !== "production" && isDevelopmentOrigin(origin))) {
        callback(null, true);
        return;
      }
      if (nodeEnvironment === "production" && allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(new ApiError(403, "Origen no permitido"));
    },
    credentials: true
  };
}
