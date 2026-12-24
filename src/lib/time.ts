/**
 * Utilidades de fecha y hora con zona horaria explícita (la de la empresa).
 * Las fechas "de calendario" se manejan como claves "YYYY-MM-DD" para evitar
 * errores de zona horaria; los instantes, como Date/ISO en UTC.
 */

export const DEFAULT_TZ = "Europe/Madrid";

const keyFormatters = new Map<string, Intl.DateTimeFormat>();
function keyFormatter(tz: string) {
  let f = keyFormatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" });
    keyFormatters.set(tz, f);
  }
  return f;
}

/** Día de calendario (en la zona indicada) de un instante. */
export function dateKey(date: Date | string, tz = DEFAULT_TZ): string {
  return keyFormatter(tz).format(typeof date === "string" ? new Date(date) : date);
}

export function isDateKey(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function isTime(value: unknown): value is string {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

/** Diferencia (ms) entre la hora local de `tz` y UTC en un instante dado. */
function tzOffsetMs(utcMs: number, tz: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(new Date(utcMs));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

/** Instante UTC correspondiente a una fecha y hora locales de `tz`. */
export function zonedToUtc(key: string, time: string, tz = DEFAULT_TZ): Date {
  const [y, m, d] = key.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  let result = guess - tzOffsetMs(guess, tz);
  // Segunda pasada: corrige si el cambio de horario cae entre medias.
  result = guess - tzOffsetMs(result, tz);
  return new Date(result);
}

export function startOfDay(key: string, tz = DEFAULT_TZ): Date {
  return zonedToUtc(key, "00:00", tz);
}

export function addDays(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

/** Lunes de la semana del día dado. */
export function startOfWeek(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 domingo
  return addDays(key, -((dow + 6) % 7));
}

export function startOfMonth(key: string): string {
  return `${key.slice(0, 7)}-01`;
}

export function addMonths(key: string, months: number): string {
  const [y, m] = key.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + months, 1));
  return dt.toISOString().slice(0, 10);
}

export function daysBetween(fromKey: string, toKeyExclusive: string): string[] {
  const out: string[] = [];
  for (let k = fromKey; k < toKeyExclusive; k = addDays(k, 1)) out.push(k);
  return out;
}

/* ------------------------------- Formato ---------------------------------- */

export function formatTime(date: Date | string, tz = DEFAULT_TZ): string {
  return new Intl.DateTimeFormat("es-ES", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(
    typeof date === "string" ? new Date(date) : date,
  );
}

function capitalize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** "Jueves, 24 de diciembre" a partir de una clave de día. */
export function formatDayLong(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  return capitalize(
    new Intl.DateTimeFormat("es-ES", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(
      new Date(Date.UTC(y, m - 1, d)),
    ),
  );
}

/** "jue 24" */
export function formatDayShort(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  return new Intl.DateTimeFormat("es-ES", { timeZone: "UTC", weekday: "short", day: "numeric" })
    .format(new Date(Date.UTC(y, m - 1, d)))
    .replace(".", "");
}

/** "diciembre de 2026" */
export function formatMonth(key: string): string {
  const [y, m] = key.split("-").map(Number);
  return capitalize(
    new Intl.DateTimeFormat("es-ES", { timeZone: "UTC", month: "long", year: "numeric" }).format(new Date(Date.UTC(y, m - 1, 1))),
  );
}

/** "7 h 05 min", "45 min", "0 min" */
export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds / 60));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} min`;
  return `${h} h ${String(m).padStart(2, "0")} min`;
}

/** "07:05:09" para contadores en directo. */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/** Fecha y hora relativas cortas para listas ("hoy 09:15", "ayer 18:02", "12 dic 10:00"). */
export function formatWhen(date: Date | string, nowKey: string, tz = DEFAULT_TZ): string {
  const k = dateKey(date, tz);
  const t = formatTime(date, tz);
  if (k === nowKey) return `hoy ${t}`;
  if (k === addDays(nowKey, -1)) return `ayer ${t}`;
  if (k === addDays(nowKey, 1)) return `mañana ${t}`;
  const [y, m, d] = k.split("-").map(Number);
  const sameYear = k.slice(0, 4) === nowKey.slice(0, 4);
  const day = new Intl.DateTimeFormat("es-ES", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  })
    .format(new Date(Date.UTC(y, m - 1, d)))
    .replace(".", "");
  return `${day} ${t}`;
}

/** Hora actual. Solo en código de servidor que ya ha leído datos de la petición (io()). */
export function currentTimeMs(): number {
  return Date.now();
}
