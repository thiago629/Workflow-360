import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Clock3, Download, History, Users } from "lucide-react";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/ui/page-header";
import { PeriodNav, StatTile } from "@/components/ui/period-nav";
import { Badge, Card, CardHeader, buttonClass } from "@/components/ui/primitives";
import { getTeam } from "@/features/team/queries";
import { resolvePeriod } from "@/features/time/period";
import {
  getOpenTeamSessions,
  getRevisions,
  getTeamCorrections,
  getTeamSessions,
  sessionTotals,
  summarizeByDay,
} from "@/features/time/queries";
import { DayBars } from "@/features/time/day-bars";
import { ReviewForm } from "@/features/time/review-ui";
import { isUuid } from "@/lib/action-result";
import { requireAdminArea } from "@/lib/auth/guards";
import { currentTimeMs, dateKey, formatDayLong, formatDuration, formatTime, formatWhen } from "@/lib/time";

export const metadata: Metadata = { title: "Control horario" };

export default function ControlHorarioPage(props: PageProps<"/admin/control-horario">) {
  return (
    <div className="space-y-6">
      <PageHeader title="Control horario" description="Jornadas del equipo, quién está trabajando ahora y solicitudes de corrección." />
      <Suspense fallback={<PageSkeleton />}>
        <ControlHorario searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

async function ControlHorario({ searchParams }: { searchParams: PageProps<"/admin/control-horario">["searchParams"] }) {
  const ctx = await requireAdminArea();
  const params = await searchParams;
  const tz = ctx.active.timezone;
  const nowMs = currentTimeMs();
  const today = dateKey(new Date(nowMs), tz);
  const p = resolvePeriod(params, today);
  const companyId = ctx.active.companyId;
  const person = typeof params.persona === "string" && isUuid(params.persona) ? params.persona : undefined;

  const [team, sessions, open, pending, resolved] = await Promise.all([
    getTeam(companyId),
    getTeamSessions(companyId, p.from, p.to, tz, person),
    getOpenTeamSessions(companyId),
    getTeamCorrections(companyId, "pending"),
    getTeamCorrections(companyId, "resolved", 10),
  ]);
  const byEmp = new Map(team.map((m) => [m.employeeId, m]));
  const byUser = new Map(team.map((m) => [m.userId, m]));
  const name = (employeeId: string) => byEmp.get(employeeId)?.name ?? "Persona";
  const selected = person ? byEmp.get(person) : undefined;

  const href = (o: { periodo?: string; fecha?: string; persona?: string | null }) => {
    const q = new URLSearchParams({ periodo: o.periodo ?? p.kind, fecha: o.fecha ?? p.from });
    const per = o.persona === undefined ? person : o.persona;
    if (per) q.set("persona", per);
    return `/admin/control-horario?${q}`;
  };

  // Resumen por persona en el periodo.
  const perPerson = new Map<string, { effective: number; breaks: number; days: Set<string>; open: boolean }>();
  for (const s of sessions) {
    const t = sessionTotals(s, nowMs);
    const cur = perPerson.get(s.employee_id) ?? { effective: 0, breaks: 0, days: new Set<string>(), open: false };
    cur.effective += t.effective;
    cur.breaks += t.breaks;
    cur.days.add(dateKey(s.started_at, tz));
    cur.open ||= !s.ended_at;
    perPerson.set(s.employee_id, cur);
  }
  const activeTeam = team.filter((m) => m.status === "active");
  const revisions = selected ? await getRevisions(sessions.map((s) => s.id)) : [];
  const revBySession = new Map<string, typeof revisions>();
  for (const r of revisions) revBySession.set(r.session_id, [...(revBySession.get(r.session_id) ?? []), r]);
  const summary = selected ? summarizeByDay(sessions, p.from, p.to, tz, nowMs) : null;

  return (
    <>
      {pending.length > 0 ? (
        <Card id="solicitudes" className="border-warning/40">
          <CardHeader title={`Correcciones pendientes (${pending.length})`} description="Al aprobar, el cambio se aplica y queda en el historial; el registro original se conserva." />
          <ul className="divide-y">
            {pending.map((c) => {
              const key = dateKey(c.requested_started_at, tz);
              return (
                <li key={c.id} className="grid gap-3 py-4 first:pt-0 md:grid-cols-[1fr_320px]">
                  <div className="min-w-0">
                    <p className="font-semibold">{name(c.employee_id)}</p>
                    <p className="text-sm">
                      {c.session_id ? "Corregir jornada" : "Jornada no registrada"}: {formatDayLong(key)},{" "}
                      <strong className="tabular-nums">
                        {formatTime(c.requested_started_at, tz)}–{formatTime(c.requested_ended_at, tz)}
                      </strong>
                    </p>
                    <p className="text-sm text-muted [overflow-wrap:anywhere]">«{c.reason}»</p>
                    <p className="mt-1 text-xs text-muted">Enviada {formatWhen(c.created_at, today, tz)}</p>
                  </div>
                  <ReviewForm id={c.id} selfRequest={c.created_by === ctx.userId} />
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}

      <Card>
        <CardHeader title="Ahora mismo" description={open.length ? `${open.length} ${open.length === 1 ? "persona con la jornada abierta" : "personas con la jornada abierta"}` : "Nadie tiene la jornada abierta."} />
        {open.length ? (
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {open.map((s) => {
              const onBreak = s.work_breaks.some((b) => !b.ended_at);
              return (
                <li key={s.id} className="flex items-center gap-3 rounded-2xl border px-3 py-2.5">
                  <span className={`size-2.5 shrink-0 rounded-full ${onBreak ? "bg-warning" : "bg-success"}`} aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{name(s.employee_id)}</p>
                    <p className="text-xs text-muted">
                      {onBreak ? "En pausa" : "Trabajando"} · desde {formatWhen(s.started_at, today, tz)}
                      {s.start_location ? ` · ${s.start_location.label}` : ""}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : null}
      </Card>

      <Card>
        <PeriodNav
          views={[
            { key: "semana", label: "Semana", href: href({ periodo: "semana" }) },
            { key: "mes", label: "Mes", href: href({ periodo: "mes" }) },
          ]}
          current={p.kind}
          title={p.title}
          prevHref={href({ fecha: p.prev })}
          nextHref={p.next <= today ? href({ fecha: p.next }) : null}
          todayHref={p.containsToday ? null : href({ fecha: today })}
        />
        <form action="/admin/control-horario" className="mt-4 flex flex-wrap items-end gap-2">
          <input type="hidden" name="periodo" value={p.kind} />
          <input type="hidden" name="fecha" value={p.from} />
          <label className="min-w-56 flex-1 space-y-1.5 text-sm font-medium">
            Persona
            <select
              name="persona"
              defaultValue={person ?? ""}
              className="h-11 w-full rounded-[var(--radius-control)] border bg-surface px-3 text-sm focus:border-primary focus:outline-none focus:ring-4 focus:ring-ring"
            >
              <option value="">Todo el equipo</option>
              {team.map((m) => (
                <option key={m.employeeId} value={m.employeeId}>
                  {m.name}
                  {m.status === "inactive" ? " (desactivada)" : ""}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className={buttonClass("secondary")}>
            Ver
          </button>
          <Link href={`/admin/informes?mes=${p.from.slice(0, 7)}${person ? `&persona=${person}` : ""}`} className={buttonClass("ghost")}>
            <Download className="size-4" aria-hidden /> Exportar
          </Link>
        </form>
      </Card>

      {!selected ? (
        <Card className="p-0">
          <div className="p-5 pb-0">
            <CardHeader title="Horas por persona" description="Horas efectivas (sin pausas) en el periodo." />
          </div>
          {activeTeam.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="border-y bg-surface-muted text-left text-xs font-semibold uppercase tracking-wide text-muted">
                    <th scope="col" className="px-5 py-2.5">Persona</th>
                    <th scope="col" className="px-3 py-2.5 text-right">Horas</th>
                    <th scope="col" className="px-3 py-2.5 text-right">Días</th>
                    <th scope="col" className="px-3 py-2.5 text-right">Pausas</th>
                    <th scope="col" className="px-5 py-2.5"><span className="sr-only">Detalle</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {activeTeam.map((m) => {
                    const s = perPerson.get(m.employeeId);
                    return (
                      <tr key={m.employeeId} className="hover:bg-surface-muted/60">
                        <td className="px-5 py-3">
                          <p className="font-medium">{m.name}</p>
                          <p className="text-xs text-muted">{m.departmentName ?? m.jobTitle ?? m.email}</p>
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums">
                          {s ? formatDuration(s.effective) : "—"} {s?.open ? <Badge tone="success">en curso</Badge> : null}
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums">{s ? s.days.size : 0}</td>
                        <td className="px-3 py-3 text-right tabular-nums text-muted">{s ? formatDuration(s.breaks) : "—"}</td>
                        <td className="px-5 py-3 text-right">
                          <Link href={href({ persona: m.employeeId })} className="text-sm font-medium text-primary hover:underline">
                            Ver detalle
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState icon={<Users className="size-6" aria-hidden />} title="No hay personas en el equipo" text="Invita a alguien desde Trabajadores." />
          )}
        </Card>
      ) : (
        <>
          <Card>
            <CardHeader
              title={selected.name}
              description={`${selected.email}${selected.departmentName ? ` · ${selected.departmentName}` : ""}`}
              action={
                <Link href={href({ persona: null })} className="text-sm font-medium text-primary hover:underline">
                  Ver todo el equipo
                </Link>
              }
            />
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <StatTile label="Horas trabajadas" value={formatDuration(summary!.totalEffective)} />
              <StatTile label="Días con registro" value={String(summary!.daysWorked)} />
              <StatTile label="Media por día" value={formatDuration(summary!.averagePerDay)} />
              <StatTile label="En pausas" value={formatDuration(summary!.totalBreaks)} />
            </div>
            <div className="mt-5">
              <DayBars days={summary!.days} todayKey={today} compact={p.kind === "mes"} />
            </div>
          </Card>
          <Card>
            <CardHeader title="Registros" description={sessions.length ? undefined : "Sin registros en este periodo."} />
            {sessions.length ? (
              <ul className="divide-y">
                {sessions.map((s) => {
                  const t = sessionTotals(s, nowMs);
                  const key = dateKey(s.started_at, tz);
                  const revs = (revBySession.get(s.id) ?? []).filter((r) => r.reason?.startsWith("correction"));
                  return (
                    <li key={s.id} className="py-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="font-medium">{formatDayLong(key)}</p>
                          <p className="text-sm tabular-nums text-muted">
                            {formatTime(s.started_at, tz)} – {s.ended_at ? formatTime(s.ended_at, tz) : "en curso"}
                            {s.work_breaks.length ? ` · ${s.work_breaks.length} ${s.work_breaks.length === 1 ? "pausa" : "pausas"} (${formatDuration(t.breaks)})` : ""}
                            {s.start_location ? ` · ${s.start_location.label}` : ""}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          {s.source === "correction" ? <Badge tone="primary">Añadida por corrección</Badge> : null}
                          {revs.length && s.source !== "correction" ? <Badge tone="warning">Corregida</Badge> : null}
                          <span className="font-semibold tabular-nums">{formatDuration(t.effective)}</span>
                        </div>
                      </div>
                      {revs.length ? (
                        <details className="mt-2 rounded-xl bg-surface-muted/60 px-3 py-2 text-xs">
                          <summary className="flex cursor-pointer items-center gap-1.5 font-medium">
                            <History className="size-3.5" aria-hidden /> Historial de cambios
                          </summary>
                          <ul className="mt-2 space-y-1.5 text-muted">
                            {revs.map((r) => (
                              <li key={r.id}>
                                {formatWhen(r.changed_at, today, tz)} · {r.changed_by ? byUser.get(r.changed_by)?.name ?? "Otra persona" : "Sistema"}:{" "}
                                {r.before
                                  ? `${formatTime(String(r.before.started_at), tz)}–${r.before.ended_at ? formatTime(String(r.before.ended_at), tz) : "?"} → `
                                  : "alta "}
                                {formatTime(String(r.after.started_at), tz)}–{r.after.ended_at ? formatTime(String(r.after.ended_at), tz) : "?"}
                                {r.reason ? ` · ${r.reason.replace(/^correction: /, "")}` : ""}
                              </li>
                            ))}
                          </ul>
                        </details>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyState icon={<Clock3 className="size-6" aria-hidden />} title="Sin registros" text="Esta persona no tiene jornadas en el periodo." />
            )}
          </Card>
        </>
      )}

      {resolved.length > 0 ? (
        <Card>
          <CardHeader title="Últimas correcciones resueltas" />
          <ul className="divide-y text-sm">
            {resolved.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span>
                  <strong className="font-medium">{name(c.employee_id)}</strong> · {formatDayLong(dateKey(c.requested_started_at, tz))}{" "}
                  {formatTime(c.requested_started_at, tz)}–{formatTime(c.requested_ended_at, tz)}
                </span>
                <Badge tone={c.status === "approved" ? "success" : "danger"}>{c.status === "approved" ? "Aprobada" : "Rechazada"}</Badge>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </>
  );
}
