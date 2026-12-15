import {
  calculateInclusiveDuration,
  calculateScheduleEndDate
} from "../../utils/workOrderSchedule";

export interface WorkOrderScheduleDraft {
  enabled: boolean;
  fechaProgramadaInicio: string;
  fechaProgramadaFin: string;
  duracionDias: string;
}

interface WorkOrderScheduleFieldsProps {
  value: WorkOrderScheduleDraft;
  onChange: (value: WorkOrderScheduleDraft) => void;
}

export const emptyWorkOrderSchedule: WorkOrderScheduleDraft = {
  enabled: false,
  fechaProgramadaInicio: "",
  fechaProgramadaFin: "",
  duracionDias: "1"
};

export function scheduleDraftError(value: WorkOrderScheduleDraft): string | undefined {
  if (!value.enabled) return undefined;
  if (!value.fechaProgramadaInicio) return "Selecciona la fecha de inicio para programar la OT.";
  if (!value.fechaProgramadaFin) return "Indica la fecha de fin o la cantidad de días.";
  const duration = Number(value.duracionDias);
  if (!Number.isInteger(duration) || duration < 1 || duration > 365) {
    return "La duración debe estar entre 1 y 365 días.";
  }
  const actualDuration = calculateInclusiveDuration(value.fechaProgramadaInicio, value.fechaProgramadaFin);
  if (!actualDuration) return "La fecha de fin no puede ser anterior a la fecha de inicio.";
  if (actualDuration > 365) return "La programación no puede superar 365 días.";
  if (actualDuration !== duration) return "La duración debe coincidir con las fechas indicadas.";
  return undefined;
}

export function WorkOrderScheduleFields({ value, onChange }: WorkOrderScheduleFieldsProps): JSX.Element {
  function updateDuration(durationValue: string): void {
    const duration = Number(durationValue);
    onChange({
      ...value,
      duracionDias: durationValue,
      ...(value.fechaProgramadaInicio && Number.isInteger(duration) && duration >= 1 && duration <= 365
        ? { fechaProgramadaFin: calculateScheduleEndDate(value.fechaProgramadaInicio, duration) ?? "" }
        : {})
    });
  }

  function updateStart(start: string): void {
    const duration = Number(value.duracionDias);
    onChange({
      ...value,
      enabled: Boolean(start),
      fechaProgramadaInicio: start,
      fechaProgramadaFin: start && Number.isInteger(duration) && duration >= 1 && duration <= 365
        ? calculateScheduleEndDate(start, duration) ?? ""
        : ""
    });
  }

  function updateEnd(end: string): void {
    const duration = calculateInclusiveDuration(value.fechaProgramadaInicio, end);
    onChange({
      ...value,
      enabled: Boolean(value.fechaProgramadaInicio || end),
      fechaProgramadaFin: end,
      ...(duration ? { duracionDias: String(duration) } : {})
    });
  }

  return (
    <section className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4">
      <div>
        <h3 className="font-semibold text-slate-900">Programación (opcional)</h3>
        <p className="mt-1 text-sm text-slate-600">Completa la fecha de inicio para programar esta OT.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm font-medium text-slate-900">
          Fecha de inicio
          <input
            type="date"
            required={value.enabled}
            value={value.fechaProgramadaInicio}
            onChange={(event) => updateStart(event.target.value)}
            className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-slate-900"
          />
        </label>
        <label className="grid gap-1 text-sm font-medium text-slate-900">
          Fecha de fin (inclusive)
          <input
            type="date"
            required={value.enabled}
            min={value.fechaProgramadaInicio || undefined}
            value={value.fechaProgramadaFin}
            onChange={(event) => updateEnd(event.target.value)}
            className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-slate-900"
          />
        </label>
        <fieldset className="grid gap-2 sm:col-span-2">
          <legend className="text-sm font-medium text-slate-900">Cantidad de días</legend>
          <div className="flex flex-wrap gap-2">
            {[1, 2, 3, 5, 7].map((days) => (
              <button
                key={days}
                type="button"
                aria-pressed={value.duracionDias === String(days)}
                onClick={() => updateDuration(String(days))}
                className="min-h-11 min-w-11 rounded-lg border border-slate-300 bg-white px-3 text-slate-900 aria-pressed:border-slate-900 aria-pressed:bg-slate-900 aria-pressed:text-white"
              >
                {days} {days === 1 ? "día" : "días"}
              </button>
            ))}
            <label className="grid min-w-32 flex-1 gap-1 text-xs text-slate-700">
              Personalizada
              <input
                type="number"
                min="1"
                max="365"
                step="1"
                aria-label="Duración personalizada en días"
                value={value.duracionDias}
                onChange={(event) => updateDuration(event.target.value)}
                className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
              />
            </label>
          </div>
        </fieldset>
        <p className="text-sm text-slate-600 sm:col-span-2">
          {value.enabled
            ? `La OT estará programada ${value.duracionDias || "0"} ${value.duracionDias === "1" ? "día" : "días"}, contando inicio y fin.`
            : "Sin fecha de inicio, la OT se guardará sin programación."}
        </p>
        {value.enabled && scheduleDraftError(value) && (
          <p role="alert" className="text-sm text-red-700 sm:col-span-2">{scheduleDraftError(value)}</p>
        )}
        {value.enabled && (
          <button
            type="button"
            onClick={() => onChange(emptyWorkOrderSchedule)}
            className="min-h-11 justify-self-start rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 sm:col-span-2"
          >
            Quitar programación
          </button>
        )}
      </div>
    </section>
  );
}
