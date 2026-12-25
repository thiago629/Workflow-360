import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { UserRound } from "lucide-react";
import { PageHeader, PageSkeleton } from "@/components/ui/page-header";
import { PeriodNav } from "@/components/ui/period-nav";
import { Card, CardHeader } from "@/components/ui/primitives";
import { getCompanyTasksInRange, type TaskRow } from "@/features/tasks/queries";
import { TaskItem } from "@/features/tasks/task-item";
import { toTaskItem } from "@/features/tasks/view";
import { getTeam } from "@/features/team/queries";
import { getTeamSessions } from "@/features/time/queries";
import { requireAdminArea } from "@/lib/auth/guards";
import { addDays, addMonths, currentTimeMs, dateKey, daysBetween, formatDayLong, formatMonth, isDateKey, startOfDay, startOfMonth, startOfWeek } from "@/lib/time";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Calendario" };

export default function CalendarPage(props: PageProps<"/admin/calendario">) {
  return (
    <div className="space-y-6">
      <PageHeader title="Calendario" description="Tareas del equipo y días con jornada registrada." />
      <Suspense fallback={<PageSkeleton />}>
        <Calendar searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

async function Calendar({ searchParams }: { searchParams: PageProps<"/admin/calendario">["searchParams"] }) {
  const ctx = await requireAdminArea();
  const params = await searchParams;
  const tz = ctx.active.timezone;
  const nowMs = currentTimeMs();
  const today = dateKey(new Date(nowMs), tz);
  const companyId = ctx.active.companyId;
  const selected = typeof params.dia === "string" && isDateKey(params.dia) ? params.dia : today;
  const anchor = typeof params.mes === "string" && /^\d{4}-\d{2}$/.test(params.mes) ? `${params.mes}-01` : startOfMonth(selected);
  const from = startOfMonth(anchor);
  const to = addMonths(from, 1);
  const gridFrom = startOfWeek(from);
  const gridTo = addDays(startOfWeek(addDays(to, -1)), 7);

  const [team, tasks, sessions] = await Promise.all([
    getTeam(companyId),
    getCompanyTasksInRange(companyId, startOfDay(gridFrom, tz), startOfDay(gridTo, tz)),
    getTeamSessions(companyId, gridFrom, gridTo, tz),
  ]);
  const names = new Map(team.map((m) => [m.employeeId, m.name]));
  const tasksByDay = new Map<string, TaskRow[]>();
  for (const t of tasks) {
    const k = dateKey(t.due_at!, tz);
    tasksByDay.set(k, [...(tasksByDay.get(k) ?? []), t]);
  }
  const peopleByDay = new Map<string, Set<string>>();
  for (const s of sessions) {
    const k = dateKey(s.started_at, tz);
    peopleByDay.set(k, (peopleByDay.get(k) ?? new Set()).add(s.employee_id));
  }
  const month = from.slice(0, 7);
  const href = (m: string, d?: string) => `/admin/calendario?mes=${m}${d ? `&dia=${d}` : ""}`;
  const dayTasks = tasksByDay.get(selected) ?? [];
  const dayPeople = [...(peopleByDay.get(selected) ?? [])].map((id) => names.get(id) ?? "Persona");
  const opts = { userId: ctx.userId, tz, nowKey: today, nowMs, isAdmin: ctx.active.role === "admin" };

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
      <Card className="p-3 sm:p-5">
        <div className="mb-3 px-2 sm:px-0">
          <PeriodNav
            views={[{ key: "mes", label: "Mes", href: href(month) }]}
            current="mes"
            title={formatMonth(from)}
            prevHref={href(addMonths(from, -1).slice(0, 7))}
            nextHref={href(to.slice(0, 7))}
            todayHref={today >= from && today < to ? null : href(today.slice(0, 7), today)}
          />
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium text-muted">
          {["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map((d) => (
            <div key={d} className="py-1">
              {d}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {daysBetween(gridFrom, gridTo).map((k) => {
            const list = tasksByDay.get(k) ?? [];
            const people = peopleByDay.get(k)?.size ?? 0;
            const inMonth = k >= from && k < to;
            return (
              <Link
                key={k}
                href={href(month, k)}
                aria-current={k === selected ? "date" : undefined}
                aria-label={`${formatDayLong(k)}: ${list.length} tareas, ${people} personas con jornada`}
                className={cn(
                  "flex min-h-20 flex-col gap-1 rounded-xl border border-transparent p-1.5 text-left text-xs transition-colors hover:bg-surface-muted sm:min-h-24",
                  !inMonth && "opacity-40",
                  k === selected && "border-primary bg-primary-soft/50",
                )}
              >
                <span className={cn("grid size-6 place-items-center rounded-full text-sm tabular-nums", k === today && "bg-primary font-bold text-white")}>
                  {Number(k.slice(8))}
                </span>
                {list.slice(0, 2).map((t) => (
                  <span key={t.id} className={cn("hidden truncate rounded px-1 sm:block", t.status === "done" ? "bg-success-soft text-success line-through" : "bg-primary-soft text-primary")}>
                    {t.title}
                  </span>
                ))}
                {list.length > 2 ? <span className="hidden text-muted sm:block">+{list.length - 2} más</span> : null}
                {list.length ? <span className="rounded bg-primary-soft px-1 text-primary sm:hidden">{list.length}</span> : null}
                {people ? <span className="mt-auto inline-flex items-center gap-0.5 text-muted"><UserRound className="size-3" aria-hidden />{people}</span> : null}
              </Link>
            );
          })}
        </div>
      </Card>

      <div className="space-y-6">
        <Card>
          <CardHeader title={formatDayLong(selected)} description={dayTasks.length ? `${dayTasks.length} tareas` : "Sin tareas este día."} />
          {dayTasks.length ? (
            <ul className="divide-y">
              {dayTasks.map((t) => (
                <TaskItem key={t.id} task={toTaskItem(t, { ...opts, assigneeName: names.get(t.assignee_employee_id) ?? "Persona" })} />
              ))}
            </ul>
          ) : null}
          <Link href="/admin/tareas" className="mt-3 inline-block text-sm font-medium text-primary hover:underline">
            Asignar una tarea
          </Link>
        </Card>
        <Card>
          <CardHeader title="Jornadas registradas" description={dayPeople.length ? undefined : "Nadie registró jornada este día."} />
          {dayPeople.length ? (
            <ul className="space-y-1 text-sm">
              {dayPeople.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          ) : null}
          <Link href={`/admin/control-horario?periodo=semana&fecha=${selected}`} className="mt-3 inline-block text-sm font-medium text-primary hover:underline">
            Ver en control horario
          </Link>
        </Card>
      </div>
    </div>
  );
}
