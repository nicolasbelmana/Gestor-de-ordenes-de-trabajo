import mongoose from "mongoose";
import { env } from "./env.js";

export async function connectDatabase(): Promise<void> {
  const uri = env.MONGODB_URI;

  try {
    const parsed = new URL(uri);
    const database = parsed.pathname.replace(/^\/+/, "") || null;
    const explicitAuthSource = parsed.searchParams.get("authSource");

    console.info("[mongo] Connection target", {
      scheme: parsed.protocol.slice(0, -1),
      host: parsed.host,
      database,
      authSource: explicitAuthSource ?? database ?? "admin",
      authSourceExplicit: explicitAuthSource !== null,
      usernamePresent: Boolean(parsed.username),
      passwordPresent: Boolean(parsed.password),
      uriHasOuterWhitespace: uri !== uri.trim()
    });
  } catch {
    console.warn("[mongo] Could not parse URI metadata; connection string omitted");
  }

  await mongoose.connect(uri);
}
