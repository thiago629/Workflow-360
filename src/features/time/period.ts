import { addDays, addMonths, formatDayShort, formatMonth, isDateKey, startOfMonth, startOfWeek } from "@/lib/time";

export type PeriodKind = "semana" | "mes";

/** Resuelve el periodo pedido en la URL (por defecto, la semana actual). */
export function resolvePeriod(params: { periodo?: string | string[]; fecha?: string | string[] }, todayKey: string) {
  const kind: PeriodKind = params.periodo === "mes" ? "mes" : "semana";
  const anchor = typeof params.fecha === "string" && isDateKey(params.fecha) ? params.fecha : todayKey;
  const from = kind === "mes" ? startOfMonth(anchor) : startOfWeek(anchor);
  const to = kind === "mes" ? addMonths(from, 1) : addDays(from, 7);
  const prev = kind === "mes" ? addMonths(from, -1) : addDays(from, -7);
  const title = kind === "mes" ? formatMonth(from) : `${formatDayShort(from)} – ${formatDayShort(addDays(to, -1))}`;
  return { kind, from, to, prev, next: to, title, containsToday: todayKey >= from && todayKey < to, isFuture: from > todayKey };
}
