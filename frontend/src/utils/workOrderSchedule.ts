const millisecondsPerDay = 86_400_000;

function parseDateInput(value: string): Date | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime())) return undefined;
  return date.toISOString().slice(0, 10) === value ? date : undefined;
}

export function calculateScheduleEndDate(start: string, durationDays: number): string | undefined {
  const startDate = parseDateInput(start);
  if (!startDate || !Number.isInteger(durationDays) || durationDays < 1 || durationDays > 365) {
    return undefined;
  }
  return new Date(startDate.getTime() + (durationDays - 1) * millisecondsPerDay).toISOString().slice(0, 10);
}

export function calculateInclusiveDuration(start: string, end: string): number | undefined {
  const startDate = parseDateInput(start);
  const endDate = parseDateInput(end);
  if (!startDate || !endDate || endDate < startDate) return undefined;
  return Math.floor((endDate.getTime() - startDate.getTime()) / millisecondsPerDay) + 1;
}

export function toDateInputValue(value?: string): string {
  return value ? value.slice(0, 10) : "";
}

export function formatScheduleDate(value?: string): string {
  const dateValue = toDateInputValue(value);
  const date = parseDateInput(dateValue);
  if (!date) return "Sin programar";
  return new Intl.DateTimeFormat("es-AR", { dateStyle: "medium", timeZone: "UTC" }).format(date);
}

export function calendarDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function getMonthCalendarDates(month: Date): Date[] {
  const firstOfMonth = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), 1));
  const lastOfMonth = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 0));
  const firstOffset = (firstOfMonth.getUTCDay() + 6) % 7;
  const lastOffset = (lastOfMonth.getUTCDay() + 6) % 7;
  const firstDate = new Date(firstOfMonth.getTime() - firstOffset * millisecondsPerDay);
  const lastDate = new Date(lastOfMonth.getTime() + (6 - lastOffset) * millisecondsPerDay);
  const dates: Date[] = [];

  for (let date = firstDate; date <= lastDate; date = new Date(date.getTime() + millisecondsPerDay)) {
    dates.push(date);
  }
  return dates;
}

export function calendarRange(month: Date): { fechaDesde: string; fechaHasta: string } {
  const dates = getMonthCalendarDates(month);
  const first = dates[0];
  const last = dates[dates.length - 1];
  if (!first || !last) throw new Error("No se pudo calcular el rango mensual del calendario");
  return { fechaDesde: calendarDateKey(first), fechaHasta: calendarDateKey(last) };
}
