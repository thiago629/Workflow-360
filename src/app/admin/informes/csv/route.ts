import type { NextRequest } from "next/server";
import { getTeam } from "@/features/team/queries";
import { getRevisions, getTeamSessions } from "@/features/time/queries";
import { csvResponse, sessionsCsv } from "@/features/time/report";
import { isUuid } from "@/lib/action-result";
import { canUseAdmin, getSessionContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { addMonths, currentTimeMs, dateKey } from "@/lib/time";

/** Exportación CSV del registro horario. RLS limita los datos a lo que el usuario puede ver. */
export async function GET(request: NextRequest) {
  const ctx = await getSessionContext();
  if (!ctx?.active || !canUseAdmin(ctx.active)) return new Response("No autorizado", { status: 403 });
  const tz = ctx.active.timezone;
  const nowMs = currentTimeMs();
  const mes = request.nextUrl.searchParams.get("mes");
  const month = mes && /^\d{4}-(0[1-9]|1[0-2])$/.test(mes) ? mes : dateKey(new Date(nowMs), tz).slice(0, 7);
  const persona = request.nextUrl.searchParams.get("persona");
  const person = persona && isUuid(persona) ? persona : undefined;

  const from = `${month}-01`;
  const [team, sessions] = await Promise.all([
    getTeam(ctx.active.companyId),
    getTeamSessions(ctx.active.companyId, from, addMonths(from, 1), tz, person),
  ]);
  const revisions = await getRevisions(sessions.map((s) => s.id));
  const revised = new Set(revisions.filter((r) => r.reason?.startsWith("correction")).map((r) => r.session_id));
  const people = new Map(team.map((m) => [m.employeeId, { name: m.name, email: m.email }]));

  const supabase = await createClient();
  const { error } = await supabase.rpc("record_report_export", {
    p_company_id: ctx.active.companyId,
    p_period: month,
    p_rows: sessions.length,
    p_employee_id: person ?? null,
  });
  if (error) return new Response("No autorizado", { status: 403 });

  const who = person ? (people.get(person)?.name ?? "persona") : "equipo";
  return csvResponse(sessionsCsv(sessions, people, tz, nowMs, revised), `registro-horario-${month}-${who}.csv`);
}
