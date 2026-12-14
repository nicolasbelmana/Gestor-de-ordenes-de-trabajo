import path from "node:path";
import { env } from "./env.js";

export const localStorageDirectory = path.resolve(process.cwd(), env.LOCAL_STORAGE_ROOT);
