import type { NextRequest } from "next/server";
import { getRevisions, getSessions } from "@/features/time/queries";
import { csvResponse, sessionsCsv } from "@/features/time/report";
import { getSessionContext } from "@/lib/auth/session";
import { addMonths, currentTimeMs, dateKey } from "@/lib/time";

/** Cada persona puede descargar su propio registro horario. */
export async function GET(request: NextRequest) {
  const ctx = await getSessionContext();
  const employeeId = ctx?.active?.employeeId;
  if (!ctx?.active || !employeeId) return new Response("No autorizado", { status: 403 });
  const tz = ctx.active.timezone;
  const nowMs = currentTimeMs();
  const mes = request.nextUrl.searchParams.get("mes");
  const month = mes && /^\d{4}-(0[1-9]|1[0-2])$/.test(mes) ? mes : dateKey(new Date(nowMs), tz).slice(0, 7);
  const from = `${month}-01`;
  const sessions = await getSessions(employeeId, from, addMonths(from, 1), tz);
  const revisions = await getRevisions(sessions.map((s) => s.id));
  const revised = new Set(revisions.filter((r) => r.reason?.startsWith("correction")).map((r) => r.session_id));
  const people = new Map([[employeeId, { name: ctx.fullName || ctx.email, email: ctx.email }]]);
  return csvResponse(sessionsCsv(sessions, people, tz, nowMs, revised), `mi-registro-horario-${month}.csv`);
}
