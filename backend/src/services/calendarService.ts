import jwt from "jsonwebtoken";
import { z } from "zod";
import { env } from "../config/env.js";

const tokenResponseSchema = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().positive().optional()
});

export interface CalendarSyncInput {
  workOrderId: string;
  codigo: string;
  titulo: string;
  descripcion: string;
  fechaProgramadaInicio?: Date;
  fechaProgramadaFin?: Date;
  googleCalendarEventId?: string;
}

export type CalendarSyncState = "no_configurado" | "sincronizado" | "error";

export interface CalendarSyncResult {
  estado: CalendarSyncState;
  googleCalendarEventId?: string;
  error?: string;
}

export interface CalendarService {
  syncWorkOrder(input: CalendarSyncInput): Promise<CalendarSyncResult>;
}

export interface GoogleCalendarConfiguration {
  calendarId?: string;
  serviceAccountEmail?: string;
  privateKey?: string;
}

const tokenEndpoint = "https://oauth2.googleapis.com/token";
const calendarScope = "https://www.googleapis.com/auth/calendar.events";

function toCalendarDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addOneDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1));
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : "UnknownError";
}

export function createCalendarService(
  configuration: GoogleCalendarConfiguration,
  fetcher: typeof fetch = fetch
): CalendarService {
  const { calendarId, serviceAccountEmail, privateKey } = configuration;
  const configured = Boolean(calendarId && serviceAccountEmail && privateKey);
  let cachedToken: string | undefined;
  let tokenExpiresAt = 0;

  async function getAccessToken(): Promise<string> {
    if (!configured || !serviceAccountEmail || !privateKey) {
      throw new Error("Google Calendar is not configured");
    }

    const now = Math.floor(Date.now() / 1000);
    if (cachedToken && tokenExpiresAt > now + 60) return cachedToken;

    const assertion = jwt.sign({
      iss: serviceAccountEmail,
      scope: calendarScope,
      aud: tokenEndpoint,
      iat: now,
      exp: now + 3600
    }, privateKey.replace(/\\n/g, "\n"), { algorithm: "RS256" });
    const response = await fetcher(tokenEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      signal: AbortSignal.timeout(8_000),
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion
      })
    });
    if (!response.ok) throw new Error(`Google token endpoint returned ${response.status}`);

    const tokenResult = tokenResponseSchema.safeParse(await response.json());
    if (!tokenResult.success) throw new Error("Google token response was invalid");
    cachedToken = tokenResult.data.access_token;
    tokenExpiresAt = now + (tokenResult.data.expires_in ?? 3600);
    return cachedToken;
  }

  async function calendarRequest(
    method: "POST" | "PUT" | "DELETE",
    eventId?: string,
    body?: Record<string, unknown>
  ): Promise<Response> {
    if (!calendarId) throw new Error("Google Calendar is not configured");
    const token = await getAccessToken();
    const eventsUrl = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`;
    const response = await fetcher(eventId ? `${eventsUrl}/${encodeURIComponent(eventId)}` : eventsUrl, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body ? { "Content-Type": "application/json" } : {})
      },
      signal: AbortSignal.timeout(8_000),
      ...(body ? { body: JSON.stringify(body) } : {})
    });
    if (!response.ok && !((method === "DELETE" || method === "PUT") && response.status === 404)) {
      throw new Error(`Google Calendar API returned ${response.status}`);
    }
    return response;
  }

  async function createEvent(body: Record<string, unknown>): Promise<string> {
    const response = await calendarRequest("POST", undefined, body);
    const result = z.object({ id: z.string().min(1) }).safeParse(await response.json());
    if (!result.success) throw new Error("Google Calendar event response was invalid");
    return result.data.id;
  }

  return {
    async syncWorkOrder(input): Promise<CalendarSyncResult> {
      if (!configured) {
        return {
          estado: "no_configurado",
          ...(input.googleCalendarEventId ? { googleCalendarEventId: input.googleCalendarEventId } : {})
        };
      }

      try {
        if (!input.fechaProgramadaInicio || !input.fechaProgramadaFin) {
          if (input.googleCalendarEventId) {
            await calendarRequest("DELETE", input.googleCalendarEventId);
          }
          return { estado: "sincronizado" };
        }

        const event = {
          summary: `${input.codigo} - ${input.titulo}`,
          description: input.descripcion,
          start: { date: toCalendarDate(input.fechaProgramadaInicio) },
          end: { date: toCalendarDate(addOneDay(input.fechaProgramadaFin)) },
          extendedProperties: { private: { workOrderId: input.workOrderId } }
        };

        if (input.googleCalendarEventId) {
          const response = await calendarRequest("PUT", input.googleCalendarEventId, event);
          if (response.status !== 404) {
            if (response.status !== 204) {
              const result = z.object({ id: z.string().min(1) }).safeParse(await response.json());
              if (!result.success) throw new Error("Google Calendar event response was invalid");
            }
            return { estado: "sincronizado", googleCalendarEventId: input.googleCalendarEventId };
          }
        }

        return {
          estado: "sincronizado",
          googleCalendarEventId: await createEvent(event)
        };
      } catch (error) {
        console.error("Google Calendar synchronization failed", {
          workOrderId: input.workOrderId,
          errorName: errorName(error)
        });
        return {
          estado: "error",
          ...(input.googleCalendarEventId ? { googleCalendarEventId: input.googleCalendarEventId } : {}),
          error: "No se pudo sincronizar con Google Calendar"
        };
      }
    }
  };
}

export const calendarService = createCalendarService({
  ...(env.GOOGLE_CALENDAR_ID ? { calendarId: env.GOOGLE_CALENDAR_ID } : {}),
  ...(env.GOOGLE_SERVICE_ACCOUNT_EMAIL ? { serviceAccountEmail: env.GOOGLE_SERVICE_ACCOUNT_EMAIL } : {}),
  ...(env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY ? { privateKey: env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY } : {})
});
