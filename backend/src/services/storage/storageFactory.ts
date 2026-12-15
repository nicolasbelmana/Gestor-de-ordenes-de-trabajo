import { env } from "../../config/env.js";
import { localStorageDirectory } from "../../config/storage.js";
import type { StorageProvider } from "./StorageProvider.js";
import { LocalStorageProvider } from "./LocalStorageProvider.js";
import { ObjectStorageProvider } from "./ObjectStorageProvider.js";

let objectStorageProvider: ObjectStorageProvider | undefined;

export function createStorageProvider(): StorageProvider {
  if (env.STORAGE_PROVIDER === "object") {
    const { OBJECT_STORAGE_ENDPOINT, OBJECT_STORAGE_BUCKET, OBJECT_STORAGE_ACCESS_KEY, OBJECT_STORAGE_SECRET_KEY } = env;
    if (!OBJECT_STORAGE_ENDPOINT || !OBJECT_STORAGE_BUCKET || !OBJECT_STORAGE_ACCESS_KEY || !OBJECT_STORAGE_SECRET_KEY) {
      throw new Error("Object storage configuration is incomplete");
    }
    objectStorageProvider ??= new ObjectStorageProvider({
      endpoint: OBJECT_STORAGE_ENDPOINT,
      bucket: OBJECT_STORAGE_BUCKET,
      accessKey: OBJECT_STORAGE_ACCESS_KEY,
      secretKey: OBJECT_STORAGE_SECRET_KEY,
      region: env.OBJECT_STORAGE_REGION,
      publicFileBaseUrl: env.PUBLIC_FILE_BASE_URL
    });
    return objectStorageProvider;
  }
  return new LocalStorageProvider(localStorageDirectory, env.PUBLIC_FILE_BASE_URL);
}
