import type { Metadata } from "next";
import { Suspense } from "react";
import { ClipboardList } from "lucide-react";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/ui/page-header";
import { PersonFilter } from "@/components/ui/person-filter";
import { Card, CardHeader } from "@/components/ui/primitives";
import { getCompanyOpenTasks, getCompanyTasksInRange } from "@/features/tasks/queries";
import { TaskForm } from "@/features/tasks/task-form";
import { TaskItem } from "@/features/tasks/task-item";
import { toTaskItem } from "@/features/tasks/view";
import { getTeam } from "@/features/team/queries";
import { isUuid } from "@/lib/action-result";
import { requireAdminArea } from "@/lib/auth/guards";
import { addDays, currentTimeMs, dateKey, startOfDay } from "@/lib/time";

export const metadata: Metadata = { title: "Tareas" };

export default function AdminTasksPage(props: PageProps<"/admin/tareas">) {
  return (
    <div className="space-y-6">
      <PageHeader title="Tareas" description="Asigna trabajo a tu equipo y sigue su estado." />
      <Suspense fallback={<PageSkeleton />}>
        <AdminTasks searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

async function AdminTasks({ searchParams }: { searchParams: PageProps<"/admin/tareas">["searchParams"] }) {
  const ctx = await requireAdminArea();
  const params = await searchParams;
  const tz = ctx.active.timezone;
  const nowMs = currentTimeMs();
  const today = dateKey(new Date(nowMs), tz);
  const companyId = ctx.active.companyId;
  const person = typeof params.persona === "string" && isUuid(params.persona) ? params.persona : undefined;

  const [team, open, done] = await Promise.all([
    getTeam(companyId),
    getCompanyOpenTasks(companyId, person),
    getCompanyTasksInRange(companyId, startOfDay(addDays(today, -7), tz), startOfDay(addDays(today, 1), tz), person),
  ]);
  const names = new Map(team.map((m) => [m.employeeId, m.name]));
  const assignable = team.filter((m) => m.status === "active").map((m) => ({ id: m.employeeId, name: m.employeeId === ctx.active.employeeId ? `${m.name} (yo)` : m.name }));
  const opts = { userId: ctx.userId, tz, nowKey: today, nowMs, isAdmin: ctx.active.role === "admin", showDay: true };
  const recentDone = done.filter((t) => t.status === "done" || t.status === "cancelled").reverse();

  return (
    <>
      <Card>
        <CardHeader title="Nueva tarea" description="La persona asignada recibirá un aviso." />
        {assignable.length ? (
          <TaskForm people={assignable} startOpen />
        ) : (
          <p className="text-sm text-muted">No hay personas activas a las que asignar tareas.</p>
        )}
      </Card>

      <Card>
        <PersonFilter action="/admin/tareas" people={team.map((m) => ({ id: m.employeeId, name: m.name, inactive: m.status === "inactive" }))} value={person} />
      </Card>

      <Card>
        <CardHeader title="Abiertas" description={open.length ? `${open.length} pendientes o en curso` : undefined} />
        {open.length ? (
          <ul className="divide-y">
            {open.map((t) => (
              <TaskItem key={t.id} task={toTaskItem(t, { ...opts, assigneeName: names.get(t.assignee_employee_id) ?? "Persona" })} />
            ))}
          </ul>
        ) : (
          <EmptyState icon={<ClipboardList className="size-6" aria-hidden />} title="No hay tareas abiertas" text="Crea una tarea para asignarla a alguien del equipo." />
        )}
      </Card>

      {recentDone.length ? (
        <Card>
          <CardHeader title="Cerradas en los últimos 7 días" />
          <ul className="divide-y">
            {recentDone.map((t) => (
              <TaskItem key={t.id} task={toTaskItem(t, { ...opts, assigneeName: names.get(t.assignee_employee_id) ?? "Persona" })} />
            ))}
          </ul>
        </Card>
      ) : null}
    </>
  );
}
