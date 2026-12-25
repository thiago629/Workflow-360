import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PeriodNav } from "@/components/ui/period-nav";
import { Card, CardHeader } from "@/components/ui/primitives";
import { getOpenBacklog, getTasksInRange, type TaskRow } from "@/features/tasks/queries";
import { TaskForm } from "@/features/tasks/task-form";
import { TaskItem } from "@/features/tasks/task-item";
import { toTaskItem } from "@/features/tasks/view";
import { requireWorkerArea } from "@/lib/auth/guards";
import {
  addDays,
  addMonths,
  currentTimeMs,
  dateKey,
  daysBetween,
  formatDayLong,
  formatDayShort,
  formatMonth,
  isDateKey,
  startOfDay,
  startOfMonth,
  startOfWeek,
} from "@/lib/time";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Agenda" };

export default function AgendaPage(props: PageProps<"/app/agenda">) {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Agenda</h1>
        <p className="text-sm text-muted">Tus tareas por día, semana o mes.</p>
      </div>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-surface-muted" aria-busy="true" />}>
        <Agenda searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

type View = "dia" | "semana" | "mes";

async function Agenda({ searchParams }: { searchParams: PageProps<"/app/agenda">["searchParams"] }) {
  const ctx = await requireWorkerArea();
  const params = await searchParams;
  const tz = ctx.active.timezone;
  const nowMs = currentTimeMs();
  const today = dateKey(new Date(nowMs), tz);
  const view: View = params.vista === "semana" || params.vista === "mes" ? params.vista : "dia";
  const anchor = typeof params.fecha === "string" && isDateKey(params.fecha) ? params.fecha : today;

  const from = view === "mes" ? startOfMonth(anchor) : view === "semana" ? startOfWeek(anchor) : anchor;
  const to = view === "mes" ? addMonths(from, 1) : view === "semana" ? addDays(from, 7) : addDays(from, 1);
  const prev = view === "mes" ? addMonths(from, -1) : view === "semana" ? addDays(from, -7) : addDays(from, -1);
  const title =
    view === "mes" ? formatMonth(from) : view === "semana" ? `${formatDayShort(from)} – ${formatDayShort(addDays(to, -1))}` : formatDayLong(from);
  const emp = ctx.active.employeeId;

  const [tasks, backlog] = await Promise.all([
    getTasksInRange([emp], startOfDay(from, tz), startOfDay(to, tz)),
    getOpenBacklog([emp], startOfDay(today, tz)),
  ]);
  const opts = { userId: ctx.userId, tz, nowKey: today, nowMs, isAdmin: ctx.active.role === "admin" };
  const href = (v: View, f: string) => `/app/agenda?vista=${v}&fecha=${f}`;

  const byDay = new Map<string, TaskRow[]>();
  for (const t of tasks) {
    const k = dateKey(t.due_at!, tz);
    byDay.set(k, [...(byDay.get(k) ?? []), t]);
  }

  return (
    <>
      <Card>
        <PeriodNav
          views={[
            { key: "dia", label: "Día", href: href("dia", view === "dia" ? from : today >= from && today < to ? today : from) },
            { key: "semana", label: "Semana", href: href("semana", from) },
            { key: "mes", label: "Mes", href: href("mes", from) },
          ]}
          current={view}
          title={title}
          prevHref={href(view, prev)}
          nextHref={href(view, to)}
          todayHref={today >= from && today < to ? null : href(view, today)}
        />
      </Card>

      <Card>
        <TaskForm defaultDate={view === "dia" ? from : undefined} />
      </Card>

      {view === "mes" ? (
        <MonthGrid from={from} to={to} today={today} counts={byDay} />
      ) : null}

      {view === "dia" ? (
        <Card>
          <CardHeader title={from === today ? "Hoy" : formatDayLong(from)} description={tasks.length ? undefined : "Nada planificado para este día."} />
          {tasks.length ? (
            <ul className="divide-y">
              {tasks.map((t) => (
                <TaskItem key={t.id} task={toTaskItem(t, opts)} />
              ))}
            </ul>
          ) : null}
        </Card>
      ) : (
        <Card>
          <CardHeader title="Tareas del periodo" description={tasks.length ? `${tasks.length} ${tasks.length === 1 ? "tarea" : "tareas"}` : "Nada planificado en este periodo."} />
          <div className="space-y-4">
            {daysBetween(from, to)
              .filter((k) => byDay.has(k))
              .map((k) => (
                <section key={k} aria-label={formatDayLong(k)}>
                  <h3 className={cn("text-sm font-semibold", k === today && "text-primary")}>
                    <Link href={href("dia", k)} className="hover:underline">
                      {formatDayLong(k)}
                      {k === today ? " · hoy" : ""}
                    </Link>
                  </h3>
                  <ul className="divide-y">
                    {byDay.get(k)!.map((t) => (
                      <TaskItem key={t.id} task={toTaskItem(t, opts)} />
                    ))}
                  </ul>
                </section>
              ))}
          </div>
        </Card>
      )}

      {backlog.overdue.length > 0 ? (
        <Card>
          <CardHeader title="Atrasadas" description="Tareas sin terminar con fecha pasada." />
          <ul className="divide-y">
            {backlog.overdue.map((t) => (
              <TaskItem key={t.id} task={toTaskItem(t, { ...opts, showDay: true })} />
            ))}
          </ul>
        </Card>
      ) : null}

      {backlog.undated.length > 0 ? (
        <Card>
          <CardHeader title="Sin fecha" description="Pendientes que aún no tienen día." />
          <ul className="divide-y">
            {backlog.undated.map((t) => (
              <TaskItem key={t.id} task={toTaskItem(t, opts)} />
            ))}
          </ul>
        </Card>
      ) : null}
    </>
  );
}

function MonthGrid({ from, to, today, counts }: { from: string; to: string; today: string; counts: Map<string, TaskRow[]> }) {
  const start = startOfWeek(from);
  const cells = daysBetween(start, addDays(startOfWeek(addDays(to, -1)), 7));
  return (
    <Card className="p-3 sm:p-5">
      <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium text-muted">
        {["L", "M", "X", "J", "V", "S", "D"].map((d) => (
          <div key={d} className="py-1">
            {d}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {cells.map((k) => {
          const inMonth = k >= from && k < to;
          const list = counts.get(k) ?? [];
          const open = list.filter((t) => t.status === "pending" || t.status === "in_progress").length;
          return (
            <Link
              key={k}
              href={`/app/agenda?vista=dia&fecha=${k}`}
              aria-label={`${formatDayLong(k)}: ${list.length} ${list.length === 1 ? "tarea" : "tareas"}`}
              className={cn(
                "flex h-14 flex-col items-center justify-center gap-1 rounded-xl sm:h-16 text-sm transition-colors hover:bg-surface-muted",
                !inMonth && "text-muted/50",
                k === today && "bg-primary-soft font-bold text-primary",
              )}
            >
              <span className="tabular-nums">{Number(k.slice(8))}</span>
              {list.length > 0 ? (
                <span className={cn("rounded-full px-1.5 text-[10px] font-semibold leading-4", open ? "bg-primary text-white" : "bg-success-soft text-success")}>
                  {list.length}
                </span>
              ) : (
                <span className="h-4" aria-hidden />
              )}
            </Link>
          );
        })}
      </div>
    </Card>
  );
}
