import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Download } from "lucide-react";
import { PageHeader, PageSkeleton } from "@/components/ui/page-header";
import { PersonFilter } from "@/components/ui/person-filter";
import { StatTile } from "@/components/ui/period-nav";
import { Card, CardHeader, buttonClass } from "@/components/ui/primitives";
import { getTeam } from "@/features/team/queries";
import { getTeamCorrections, getTeamSessions, sessionTotals } from "@/features/time/queries";
import { isUuid } from "@/lib/action-result";
import { requireAdminArea } from "@/lib/auth/guards";
import { addMonths, currentTimeMs, dateKey, formatDuration, formatMonth } from "@/lib/time";
import { PrintButton } from "./print-button";

export const metadata: Metadata = { title: "Informes" };

export default function ReportsPage(props: PageProps<"/admin/informes">) {
  return (
    <div className="space-y-6">
      <Suspense fallback={<PageSkeleton />}>
        <Reports searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

async function Reports({ searchParams }: { searchParams: PageProps<"/admin/informes">["searchParams"] }) {
  const ctx = await requireAdminArea();
  const params = await searchParams;
  const tz = ctx.active.timezone;
  const nowMs = currentTimeMs();
  const thisMonth = dateKey(new Date(nowMs), tz).slice(0, 7);
  const month = typeof params.mes === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.mes) && params.mes <= thisMonth ? params.mes : thisMonth;
  const person = typeof params.persona === "string" && isUuid(params.persona) ? params.persona : undefined;
  const from = `${month}-01`;
  const companyId = ctx.active.companyId;

  const [team, sessions, pending] = await Promise.all([
    getTeam(companyId),
    getTeamSessions(companyId, from, addMonths(from, 1), tz, person),
    getTeamCorrections(companyId, "pending"),
  ]);
  const rows = new Map<string, { effective: number; breaks: number; days: Set<string>; sessions: number; open: number }>();
  for (const s of sessions) {
    const t = sessionTotals(s, nowMs);
    const r = rows.get(s.employee_id) ?? { effective: 0, breaks: 0, days: new Set<string>(), sessions: 0, open: 0 };
    r.effective += t.effective;
    r.breaks += t.breaks;
    r.days.add(dateKey(s.started_at, tz));
    r.sessions += 1;
    if (!s.ended_at) r.open += 1;
    rows.set(s.employee_id, r);
  }
  const people = team.filter((m) => (person ? m.employeeId === person : m.status === "active" || rows.has(m.employeeId)));
  const total = [...rows.values()].reduce((a, r) => a + r.effective, 0);
  const totalDays = [...rows.values()].reduce((a, r) => a + r.days.size, 0);
  const q = new URLSearchParams({ mes: month });
  if (person) q.set("persona", person);
  const months = Array.from({ length: 12 }, (_, i) => addMonths(`${thisMonth}-01`, -i).slice(0, 7));

  return (
    <>
      <PageHeader
        title="Informes"
        description={`Registro horario de ${formatMonth(from)} · ${ctx.active.companyName}`}
        action={
          <div className="flex flex-wrap gap-2 print:hidden">
            <a href={`/admin/informes/csv?${q}`} className={buttonClass("primary")}>
              <Download className="size-4" aria-hidden /> Descargar CSV
            </a>
            <PrintButton />
          </div>
        }
      />
      <Card className="print:hidden">
        <PersonFilter
          action="/admin/informes"
          people={team.map((m) => ({ id: m.employeeId, name: m.name, inactive: m.status === "inactive" }))}
          value={person}
          extra={
            <label className="space-y-1.5 text-sm font-medium">
              Mes
              <select name="mes" defaultValue={month} className="block h-11 rounded-[var(--radius-control)] border bg-surface px-3 text-sm">
                {months.map((m) => (
                  <option key={m} value={m}>
                    {formatMonth(`${m}-01`)}
                  </option>
                ))}
              </select>
            </label>
          }
        />
      </Card>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile label="Horas efectivas" value={formatDuration(total)} />
        <StatTile label="Jornadas" value={String(sessions.length)} />
        <StatTile label="Días-persona trabajados" value={String(totalDays)} />
        <StatTile label="Correcciones pendientes" value={String(pending.length)} />
      </div>
      <Card className="p-0">
        <div className="p-5 pb-0">
          <CardHeader title="Resumen por persona" description="Horas efectivas = tiempo entre entrada y salida menos pausas." />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] text-sm">
            <thead>
              <tr className="border-y bg-surface-muted text-left text-xs font-semibold uppercase tracking-wide text-muted">
                <th scope="col" className="px-5 py-2.5">Persona</th>
                <th scope="col" className="px-3 py-2.5 text-right">Días</th>
                <th scope="col" className="px-3 py-2.5 text-right">Jornadas</th>
                <th scope="col" className="px-3 py-2.5 text-right">Pausas</th>
                <th scope="col" className="px-5 py-2.5 text-right">Horas efectivas</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {people.map((m) => {
                const r = rows.get(m.employeeId);
                return (
                  <tr key={m.employeeId}>
                    <td className="px-5 py-3">
                      <Link href={`/admin/control-horario?periodo=mes&fecha=${from}&persona=${m.employeeId}`} className="font-medium hover:text-primary hover:underline print:no-underline">
                        {m.name}
                      </Link>
                      <p className="text-xs text-muted">{m.departmentName ?? m.email}</p>
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums">{r?.days.size ?? 0}</td>
                    <td className="px-3 py-3 text-right tabular-nums">
                      {r?.sessions ?? 0}
                      {r?.open ? <span className="text-warning"> ({r.open} abierta)</span> : null}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-muted">{r ? formatDuration(r.breaks) : "—"}</td>
                    <td className="px-5 py-3 text-right font-semibold tabular-nums">{r ? formatDuration(r.effective) : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
      <p className="text-xs text-muted">
        Los registros horarios se conservan al menos 4 años y no se borran desde la aplicación. Este informe es una ayuda de gestión; su
        validez como documento oficial debe revisarla un asesor laboral.
      </p>
    </>
  );
}
