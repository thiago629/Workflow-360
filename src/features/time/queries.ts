import "server-only";
import { createClient } from "@/lib/supabase/server";
import { addDays, dateKey, daysBetween, startOfDay } from "@/lib/time";

export type BreakRow = { id: string; started_at: string; ended_at: string | null; kind: "break" | "meal" | "other" };
export type SessionRow = {
  id: string;
  employee_id: string;
  started_at: string;
  ended_at: string | null;
  source: "app" | "correction" | "qr";
  start_location: { label: string } | null;
  end_location: { label: string } | null;
  work_breaks: BreakRow[];
};

const SESSION_SELECT =
  "id, employee_id, started_at, ended_at, source, start_location:work_locations!work_sessions_start_location_id_company_id_fkey(label), end_location:work_locations!work_sessions_end_location_id_company_id_fkey(label), work_breaks(id, started_at, ended_at, kind)";

export function sessionTotals(s: Pick<SessionRow, "started_at" | "ended_at" | "work_breaks">, nowMs: number) {
  const end = s.ended_at ? Date.parse(s.ended_at) : nowMs;
  const gross = Math.max(0, (end - Date.parse(s.started_at)) / 1000);
  const breaks = s.work_breaks.reduce((acc, b) => {
    const be = b.ended_at ? Date.parse(b.ended_at) : nowMs;
    return acc + Math.max(0, (be - Date.parse(b.started_at)) / 1000);
  }, 0);
  return { gross, breaks, effective: Math.max(0, gross - breaks) };
}

/** Sesiones de un trabajador que empiezan en [from, to) (días locales de `tz`). */
export async function getSessions(employeeId: string, fromKey: string, toKeyExclusive: string, tz: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("work_sessions")
    .select(SESSION_SELECT)
    .eq("employee_id", employeeId)
    .gte("started_at", startOfDay(fromKey, tz).toISOString())
    .lt("started_at", startOfDay(toKeyExclusive, tz).toISOString())
    .order("started_at", { ascending: false })
    .returns<SessionRow[]>();
  if (error) throw new Error("No se pudo cargar el registro horario");
  for (const s of data) s.work_breaks.sort((a, b) => a.started_at.localeCompare(b.started_at));
  return data;
}

export async function getOpenSession(employeeId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("work_sessions")
    .select(SESSION_SELECT)
    .eq("employee_id", employeeId)
    .is("ended_at", null)
    .maybeSingle<SessionRow>();
  if (error) throw new Error("No se pudo cargar la jornada en curso");
  if (data) data.work_breaks.sort((a, b) => a.started_at.localeCompare(b.started_at));
  return data;
}

export type DaySummary = {
  key: string;
  effective: number;
  breaks: number;
  sessions: number;
  firstIn: string | null;
  lastOut: string | null;
  open: boolean;
};

/** Resumen por día (la jornada se atribuye al día en que empieza). */
export function summarizeByDay(sessions: SessionRow[], fromKey: string, toKeyExclusive: string, tz: string, nowMs: number) {
  const days = new Map<string, DaySummary>(
    daysBetween(fromKey, toKeyExclusive).map((k) => [
      k,
      { key: k, effective: 0, breaks: 0, sessions: 0, firstIn: null, lastOut: null, open: false },
    ]),
  );
  for (const s of sessions) {
    const d = days.get(dateKey(s.started_at, tz));
    if (!d) continue;
    const t = sessionTotals(s, nowMs);
    d.effective += t.effective;
    d.breaks += t.breaks;
    d.sessions += 1;
    if (!d.firstIn || s.started_at < d.firstIn) d.firstIn = s.started_at;
    if (s.ended_at && (!d.lastOut || s.ended_at > d.lastOut)) d.lastOut = s.ended_at;
    if (!s.ended_at) d.open = true;
  }
  const list = [...days.values()];
  const worked = list.filter((d) => d.sessions > 0);
  const total = worked.reduce((a, d) => a + d.effective, 0);
  return {
    days: list,
    totalEffective: total,
    totalBreaks: worked.reduce((a, d) => a + d.breaks, 0),
    daysWorked: worked.length,
    averagePerDay: worked.length ? total / worked.length : 0,
  };
}

export type CorrectionRow = {
  id: string;
  session_id: string | null;
  requested_started_at: string;
  requested_ended_at: string;
  reason: string;
  status: "pending" | "approved" | "rejected" | "cancelled";
  review_comment: string | null;
  created_at: string;
};

export async function getMyCorrections(employeeId: string, limit = 20) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("correction_requests")
    .select("id, session_id, requested_started_at, requested_ended_at, reason, status, review_comment, created_at")
    .eq("employee_id", employeeId)
    .order("created_at", { ascending: false })
    .limit(limit)
    .returns<CorrectionRow[]>();
  if (error) throw new Error("No se pudieron cargar las solicitudes");
  return data;
}

export type LocationRow = {
  id: string;
  label: string;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  accuracy_m: number | null;
  source: "manual" | "map_pick" | "device_gps";
  notes: string | null;
  captured_at: string;
};

export async function getMyLocations(employeeId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("work_locations")
    .select("id, label, address, latitude, longitude, accuracy_m, source, notes, captured_at")
    .eq("employee_id", employeeId)
    .order("captured_at", { ascending: false })
    .limit(100)
    .returns<LocationRow[]>();
  if (error) throw new Error("No se pudieron cargar las ubicaciones");
  return data;
}

/** Estado de la tarjeta de fichaje (solo datos confirmados por la base de datos). */
export async function getClockState(employeeId: string, tz: string, nowMs: number) {
  const today = dateKey(new Date(nowMs), tz);
  const [open, todaySessions, locations] = await Promise.all([
    getOpenSession(employeeId),
    getSessions(employeeId, today, addDays(today, 1), tz),
    getMyLocations(employeeId),
  ]);
  const closed = todaySessions.filter((s) => s.ended_at);
  return {
    tz,
    serverNow: nowMs,
    open: open
      ? {
          id: open.id,
          startedAt: open.started_at,
          closedBreakSeconds: open.work_breaks
            .filter((b) => b.ended_at)
            .reduce((a, b) => a + (Date.parse(b.ended_at!) - Date.parse(b.started_at)) / 1000, 0),
          openBreak: (() => {
            const b = open.work_breaks.find((x) => !x.ended_at);
            return b ? { startedAt: b.started_at, kind: b.kind } : null;
          })(),
          startLocation: open.start_location?.label ?? null,
        }
      : null,
    todayClosedSeconds: closed.reduce((a, s) => a + sessionTotals(s, nowMs).effective, 0),
    todayClosedSessions: closed.length,
    lastOut: closed.map((s) => s.ended_at!).sort().at(-1) ?? null,
    locations: locations.slice(0, 20).map((l) => ({ id: l.id, label: l.label })),
  };
}

/** Jornadas del equipo visible (RLS) que empiezan en [from, to). */
export async function getTeamSessions(companyId: string, fromKey: string, toKeyExclusive: string, tz: string, employeeId?: string) {
  const supabase = await createClient();
  let q = supabase
    .from("work_sessions")
    .select(SESSION_SELECT)
    .eq("company_id", companyId)
    .gte("started_at", startOfDay(fromKey, tz).toISOString())
    .lt("started_at", startOfDay(toKeyExclusive, tz).toISOString())
    .order("started_at", { ascending: false })
    .limit(2000);
  if (employeeId) q = q.eq("employee_id", employeeId);
  const { data, error } = await q.returns<SessionRow[]>();
  if (error) throw new Error("No se pudo cargar el registro horario");
  for (const s of data) s.work_breaks.sort((a, b) => a.started_at.localeCompare(b.started_at));
  return data;
}

export async function getOpenTeamSessions(companyId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("work_sessions")
    .select(SESSION_SELECT)
    .eq("company_id", companyId)
    .is("ended_at", null)
    .order("started_at")
    .returns<SessionRow[]>();
  if (error) throw new Error("No se pudo cargar quién está trabajando");
  return data;
}

export type TeamCorrection = CorrectionRow & { employee_id: string; created_by: string };

export async function getTeamCorrections(companyId: string, status: "pending" | "resolved", limit = 50) {
  const supabase = await createClient();
  let q = supabase
    .from("correction_requests")
    .select("id, employee_id, created_by, session_id, requested_started_at, requested_ended_at, reason, status, review_comment, created_at")
    .eq("company_id", companyId)
    .order("created_at", { ascending: status === "pending" })
    .limit(limit);
  q = status === "pending" ? q.eq("status", "pending") : q.in("status", ["approved", "rejected"]);
  const { data, error } = await q.returns<TeamCorrection[]>();
  if (error) throw new Error("No se pudieron cargar las solicitudes");
  return data;
}

export type RevisionRow = {
  id: number;
  session_id: string;
  entity: "session" | "break";
  change_type: "insert" | "update";
  before: Record<string, unknown> | null;
  after: Record<string, unknown>;
  reason: string | null;
  changed_by: string | null;
  changed_at: string;
};

export async function getRevisions(sessionIds: string[]) {
  if (sessionIds.length === 0) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("work_session_revisions")
    .select("id, session_id, entity, change_type, before, after, reason, changed_by, changed_at")
    .in("session_id", sessionIds)
    .order("changed_at")
    .returns<RevisionRow[]>();
  if (error) throw new Error("No se pudo cargar el historial");
  return data;
}

export type TeamLocationRow = LocationRow & { employee_id: string };

export async function getTeamLocations(companyId: string, employeeId?: string) {
  const supabase = await createClient();
  let q = supabase
    .from("work_locations")
    .select("id, employee_id, label, address, latitude, longitude, accuracy_m, source, notes, captured_at")
    .eq("company_id", companyId)
    .order("captured_at", { ascending: false })
    .limit(300);
  if (employeeId) q = q.eq("employee_id", employeeId);
  const { data, error } = await q.returns<TeamLocationRow[]>();
  if (error) throw new Error("No se pudieron cargar las ubicaciones");
  return data;
}
