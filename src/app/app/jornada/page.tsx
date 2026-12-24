import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Coffee, MapPin, UtensilsCrossed } from "lucide-react";
import { PeriodNav, StatTile } from "@/components/ui/period-nav";
import { Badge, Card, CardHeader } from "@/components/ui/primitives";
import { CancelCorrection, CorrectionForm } from "@/features/time/correction-form";
import { DayBars } from "@/features/time/day-bars";
import { resolvePeriod } from "@/features/time/period";
import { getMyCorrections, getSessions, sessionTotals, summarizeByDay } from "@/features/time/queries";
import { requireWorkerArea } from "@/lib/auth/guards";
import { currentTimeMs, dateKey, formatDayLong, formatDuration, formatTime, formatWhen } from "@/lib/time";

export const metadata: Metadata = { title: "Mi jornada" };

export default function JornadaPage(props: PageProps<"/app/jornada">) {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Mi jornada</h1>
        <p className="text-sm text-muted">Tu registro horario, horas trabajadas y solicitudes de corrección.</p>
      </div>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-surface-muted" aria-busy="true" />}>
        <Jornada searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

const STATUS = {
  pending: { label: "Pendiente", tone: "warning" },
  approved: { label: "Aprobada", tone: "success" },
  rejected: { label: "Rechazada", tone: "danger" },
  cancelled: { label: "Cancelada", tone: "neutral" },
} as const;

async function Jornada({ searchParams }: { searchParams: PageProps<"/app/jornada">["searchParams"] }) {
  const ctx = await requireWorkerArea();
  const params = await searchParams;
  const tz = ctx.active.timezone;
  const nowMs = currentTimeMs();
  const today = dateKey(new Date(nowMs), tz);
  const p = resolvePeriod(params, today);
  const emp = ctx.active.employeeId;

  const [sessions, corrections] = await Promise.all([getSessions(emp, p.from, p.to, tz), getMyCorrections(emp)]);
  const summary = summarizeByDay(sessions, p.from, p.to, tz, nowMs);
  const pendingBySession = new Set(corrections.filter((c) => c.status === "pending" && c.session_id).map((c) => c.session_id));

  const href = (periodo: string, fecha: string) => `/app/jornada?periodo=${periodo}&fecha=${fecha}`;

  return (
    <>
      <Card>
        <PeriodNav
          views={[
            { key: "semana", label: "Semana", href: href("semana", p.from) },
            { key: "mes", label: "Mes", href: href("mes", p.from) },
          ]}
          current={p.kind}
          title={p.title}
          prevHref={href(p.kind, p.prev)}
          nextHref={p.next <= today ? href(p.kind, p.next) : null}
          todayHref={p.containsToday ? null : href(p.kind, today)}
        />
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatTile label="Horas trabajadas" value={formatDuration(summary.totalEffective)} />
          <StatTile label="Días con registro" value={String(summary.daysWorked)} />
          <StatTile label="Media por día" value={formatDuration(summary.averagePerDay)} />
          <StatTile label="En pausas" value={formatDuration(summary.totalBreaks)} />
        </div>
        <div className="mt-5">
          <DayBars days={summary.days} todayKey={today} compact={p.kind === "mes"} />
        </div>
        <p className="mt-3 text-xs text-muted">
          Horas efectivas (sin pausas). Cada jornada cuenta en el día en que empieza. Las barras verdes están en curso.
        </p>
      </Card>

      <Card>
        <CardHeader
          title="Registros del periodo"
          description={sessions.length ? undefined : "No hay registros en este periodo."}
          action={
            <a href={`/app/jornada/csv?mes=${p.from.slice(0, 7)}`} className="text-sm font-medium text-primary hover:underline">
              Descargar mes (CSV)
            </a>
          }
        />
        {sessions.length > 0 ? (
          <ul className="divide-y">
            {sessions.map((s) => {
              const t = sessionTotals(s, nowMs);
              const key = dateKey(s.started_at, tz);
              return (
                <li key={s.id} className="py-4 first:pt-0">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold">{formatDayLong(key)}</p>
                      <p className="text-sm tabular-nums text-muted">
                        {formatTime(s.started_at, tz)} – {s.ended_at ? formatWhen(s.ended_at, key, tz).replace(/^hoy /, "") : "en curso"}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {s.source === "correction" ? <Badge tone="primary">Corregida</Badge> : null}
                      {!s.ended_at ? <Badge tone="success">En curso</Badge> : null}
                      <span className="text-sm font-semibold tabular-nums">{formatDuration(t.effective)}</span>
                    </div>
                  </div>
                  {s.work_breaks.length > 0 || s.start_location || s.end_location ? (
                    <ul className="mt-2 space-y-1 text-xs text-muted">
                      {s.start_location || s.end_location ? (
                        <li className="flex items-center gap-1.5">
                          <MapPin className="size-3.5" aria-hidden />
                          {s.start_location?.label ?? "—"}
                          {s.end_location ? ` → ${s.end_location.label}` : ""}
                        </li>
                      ) : null}
                      {s.work_breaks.map((b) => (
                        <li key={b.id} className="flex items-center gap-1.5 tabular-nums">
                          {b.kind === "meal" ? <UtensilsCrossed className="size-3.5" aria-hidden /> : <Coffee className="size-3.5" aria-hidden />}
                          {b.kind === "meal" ? "Comida" : "Pausa"} {formatTime(b.started_at, tz)} – {b.ended_at ? formatTime(b.ended_at, tz) : "en curso"}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {s.ended_at ? (
                    <div className="mt-2">
                      {pendingBySession.has(s.id) ? (
                        <p className="text-xs text-warning">Corrección pendiente de revisión</p>
                      ) : (
                        <CorrectionForm
                          buttonLabel="Solicitar corrección"
                          maxDate={today}
                          target={{
                            sessionId: s.id,
                            date: key,
                            start: formatTime(s.started_at, tz),
                            end: formatTime(s.ended_at, tz),
                            label: `Corregir la jornada del ${formatDayLong(key).toLowerCase()}`,
                          }}
                        />
                      )}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : null}
        <div className="mt-4 border-t pt-4">
          <CorrectionForm
            buttonLabel="¿Olvidaste fichar algún día? Solicita el registro"
            maxDate={today}
            target={{ sessionId: null, date: today, start: "09:00", end: "17:00", label: "Solicitar una jornada no registrada" }}
          />
        </div>
      </Card>

      <Card>
        <CardHeader title="Mis solicitudes" description={corrections.length ? "Últimas 20 solicitudes de corrección." : "No has enviado ninguna solicitud."} />
        {corrections.length > 0 ? (
          <ul className="divide-y">
            {corrections.map((c) => {
              const key = dateKey(c.requested_started_at, tz);
              return (
                <li key={c.id} className="flex flex-wrap items-start justify-between gap-2 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">
                      {formatDayLong(key)} · {formatTime(c.requested_started_at, tz)}–{formatTime(c.requested_ended_at, tz)}
                    </p>
                    <p className="text-sm text-muted [overflow-wrap:anywhere]">{c.reason}</p>
                    {c.review_comment ? <p className="mt-1 text-xs text-muted">Respuesta: {c.review_comment}</p> : null}
                    <p className="mt-1 text-xs text-muted">Enviada {formatWhen(c.created_at, today, tz)}</p>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <Badge tone={STATUS[c.status].tone}>{STATUS[c.status].label}</Badge>
                    {c.status === "pending" ? <CancelCorrection id={c.id} /> : null}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : null}
      </Card>

      <p className="text-center text-xs text-muted">
        Los registros horarios se conservan 4 años y no se pueden borrar. ¿Dónde trabajas?{" "}
        <Link href="/app/ubicaciones" className="font-medium text-primary hover:underline">
          Gestiona tus ubicaciones
        </Link>
      </p>
    </>
  );
}
