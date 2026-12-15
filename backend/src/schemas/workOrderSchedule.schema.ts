import { z } from "zod";

const dateOnlyStringSchema = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  }, "Fecha no válida");

export const calendarDateQuerySchema = dateOnlyStringSchema.transform(
  (value) => new Date(`${value}T00:00:00.000Z`)
);

const scheduleDateSchema = z.union([
  z.date(),
  dateOnlyStringSchema,
  z.string().datetime({ offset: true })
]).transform((value) => {
  const date = value instanceof Date ? value : new Date(value);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}).nullable().optional();

export const workOrderScheduleShape = {
  fechaProgramadaInicio: scheduleDateSchema,
  fechaProgramadaFin: scheduleDateSchema,
  duracionDias: z.number().int().min(1).max(365).nullable().optional()
};

function daysInclusive(start: Date, end: Date): number {
  return Math.floor((end.getTime() - start.getTime()) / 86_400_000) + 1;
}

function addDays(start: Date, days: number): Date {
  return new Date(start.getTime() + days * 86_400_000);
}

function isCalendarDate(value: unknown): value is Date {
  return value instanceof Date;
}

export function withWorkOrderSchedule<T extends z.ZodRawShape>(
  fields: T,
  strict = false
) {
  const objectSchema = z.object({ ...fields, ...workOrderScheduleShape });
  const baseSchema = strict ? objectSchema.strict() : objectSchema;

  return baseSchema.superRefine((value, context) => {
    const start = value.fechaProgramadaInicio;
    const end = value.fechaProgramadaFin;
    const duration = value.duracionDias;
    const untouched = start === undefined && end === undefined && duration === undefined;
    const cleared = start === null && end === null && (duration === undefined || duration === null);
    if (untouched || cleared) return;

    if (!isCalendarDate(start)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["fechaProgramadaInicio"],
        message: "La fecha de inicio es obligatoria para programar una OT"
      });
      return;
    }

    if (isCalendarDate(end)) {
      if (end < start) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["fechaProgramadaFin"],
          message: "La fecha de fin no puede ser anterior a la de inicio"
        });
        return;
      }

      const actualDuration = daysInclusive(start, end);
      if (actualDuration > 365) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["fechaProgramadaFin"],
          message: "La programación no puede superar 365 días"
        });
      } else if (typeof duration === "number" && duration !== actualDuration) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["duracionDias"],
          message: "La duración no coincide con las fechas indicadas"
        });
      }
      return;
    }

    if (typeof duration !== "number") {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["duracionDias"],
        message: "Indica la fecha de fin o una duración de 1 a 365 días"
      });
    }
  }).transform((value) => {
    const start = value.fechaProgramadaInicio;
    const end = value.fechaProgramadaFin;
    if (!isCalendarDate(start) || end === null) return value;

    const resolvedEnd = isCalendarDate(end)
      ? end
      : typeof value.duracionDias === "number"
        ? addDays(start, value.duracionDias - 1)
        : undefined;
    if (!resolvedEnd) return value;

    return {
      ...value,
      fechaProgramadaFin: resolvedEnd,
      duracionDias: daysInclusive(start, resolvedEnd)
    };
  });
}
