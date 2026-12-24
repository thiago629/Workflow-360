import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight, Bell, BellRing, Building2, CalendarDays, Clock3, LayoutDashboard, MapPin } from "lucide-react";
import { LiveClock } from "@/components/live-clock";
import { InstallPrompt } from "@/components/pwa";
import { Badge, Card, buttonClass } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/form";
import { completeOnboarding } from "@/features/auth/actions";
import { getUnreadCount } from "@/features/notifications/queries";
import { getMyReminders } from "@/features/reminders/queries";
import { getOpenBacklog, getTasksInRange } from "@/features/tasks/queries";
import { TaskItem } from "@/features/tasks/task-item";
import { toTaskItem } from "@/features/tasks/view";
import { ClockCard } from "@/features/time/clock-card";
import { getClockState } from "@/features/time/queries";
import { addDays, currentTimeMs, dateKey, formatWhen, startOfDay } from "@/lib/time";
import { requireWorkerArea } from "@/lib/auth/guards";
import { canUseAdmin, firstName } from "@/lib/auth/session";
import { ROLE_LABELS } from "@/lib/roles";

export const metadata: Metadata = { title: "Mi día" };

export default function MyDayPage() {
  return (
    <Suspense fallback={<MyDaySkeleton />}>
      <MyDay />
    </Suspense>
  );
}

function greeting(): string {
  const hour = Number(new Date().toLocaleString("es-ES", { hour: "numeric", hour12: false, timeZone: "Europe/Madrid" }));
  if (hour < 6 || hour >= 21) return "Buenas noches";
  if (hour < 14) return "Buenos días";
  return "Buenas tardes";
}

async function MyDay() {
  const ctx = await requireWorkerArea();
  const name = firstName(ctx.fullName, ctx.email);
  const tz = ctx.active.timezone;
  const nowMs = currentTimeMs();
  const today = dateKey(new Date(nowMs), tz);
  const emp = ctx.active.employeeId;

  const [clock, todayTasks, backlog, reminders, unread] = await Promise.all([
    getClockState(emp, tz, nowMs),
    getTasksInRange([emp], startOfDay(today, tz), startOfDay(addDays(today, 1), tz)),
    getOpenBacklog([emp], startOfDay(today, tz)),
    getMyReminders(ctx.userId),
    getUnreadCount(ctx.userId),
  ]);
  const tasks = [...backlog.overdue, ...todayTasks].filter((t) => t.status !== "cancelled");
  const pending = tasks.filter((t) => t.status !== "done").length;
  const nextReminders = reminders.filter((r) => r.enabled && r.next_run_at).slice(0, 3);
  const taskOpts = { userId: ctx.userId, tz, nowKey: today, nowMs, isAdmin: ctx.active.role === "admin" };

  return (
    <div className="space-y-5">
      <section>
        <p className="text-sm text-muted">
          <LiveClock timeZone={tz} />
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">
          {greeting()}, {name}
        </h1>
      </section>

      {!ctx.onboardingCompleted ? <Welcome companyName={ctx.active.companyName} /> : null}

      <ClockCard state={clock} />

      <InstallPrompt />

      {unread > 0 ? (
        <Link href="/app/alertas" className="flex items-center gap-3 rounded-[var(--radius-card)] border border-primary/30 bg-primary-soft px-4 py-3 text-sm font-medium text-primary">
          <BellRing className="size-4" aria-hidden />
          Tienes {unread} {unread === 1 ? "aviso sin leer" : "avisos sin leer"}
          <ArrowRight className="ml-auto size-4" aria-hidden />
        </Link>
      ) : null}

      <Card>
        <div className="mb-1 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-semibold">Hoy en tu agenda</h2>
            <p className="text-sm text-muted">
              {tasks.length === 0 ? "No tienes tareas para hoy." : pending === 0 ? "Todo hecho por hoy." : `${pending} ${pending === 1 ? "tarea pendiente" : "tareas pendientes"}`}
            </p>
          </div>
          <Link href="/app/agenda" className="text-sm font-medium text-primary hover:underline">
            Ver agenda
          </Link>
        </div>
        {tasks.length > 0 ? (
          <ul className="divide-y">
            {tasks.slice(0, 6).map((t) => (
              <TaskItem key={t.id} task={toTaskItem(t, { ...taskOpts, showDay: t.due_at ? dateKey(t.due_at, tz) !== today : false })} />
            ))}
          </ul>
        ) : (
          <Link href="/app/agenda" className={buttonClass("secondary", "sm", "mt-3")}>
            Planificar una tarea
          </Link>
        )}
      </Card>

      <Card>
        <div className="mb-3 flex items-start justify-between gap-3">
          <h2 className="text-[15px] font-semibold">Próximos recordatorios</h2>
          <Link href="/app/alertas" className="text-sm font-medium text-primary hover:underline">
            Gestionar
          </Link>
        </div>
        {nextReminders.length === 0 ? (
          <p className="text-sm text-muted">No tienes recordatorios activos.</p>
        ) : (
          <ul className="space-y-2">
            {nextReminders.map((r) => (
              <li key={r.id} className="flex items-center gap-3 text-sm">
                <Bell className="size-4 shrink-0 text-muted" aria-hidden />
                <span className="min-w-0 flex-1 truncate font-medium">{r.title}</span>
                <span className="shrink-0 tabular-nums text-muted">{formatWhen(r.next_run_at!, today, tz)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="flex items-center gap-4">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
          <Building2 className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{ctx.active.companyName}</p>
          <p className="text-sm text-muted">Empresa activa</p>
        </div>
        <Badge tone="primary">{ROLE_LABELS[ctx.active.role]}</Badge>
      </Card>

      {canUseAdmin(ctx.active) ? (
        <Link href="/admin" className={buttonClass("secondary", "md", "w-full justify-between")}>
          <span className="inline-flex items-center gap-2">
            <LayoutDashboard className="size-4" aria-hidden /> Ir al panel de administración
          </span>
          <ArrowRight className="size-4" aria-hidden />
        </Link>
      ) : null}
    </div>
  );
}

const STEPS = [
  { Icon: Clock3, title: "Registra tu jornada", text: "Inicia y finaliza tu jornada, y anota tus pausas con un toque." },
  { Icon: CalendarDays, title: "Organiza tu agenda", text: "Tareas con fecha, prioridad y estado, en vista diaria, semanal y mensual." },
  { Icon: Bell, title: "Recibe recordatorios", text: "Avisos personalizados para reuniones, visitas o entregas." },
  { Icon: MapPin, title: "Ubicaciones con tu permiso", text: "Solo se registran cuando tú las añades. Nunca hay seguimiento en segundo plano." },
];

function Welcome({ companyName }: { companyName: string }) {
  return (
    <Card className="overflow-hidden p-0">
      <div className="bg-navy px-5 py-5 text-white">
        <p className="text-xs font-semibold tracking-[0.16em] text-white/60">BIENVENIDA</p>
        <h2 className="mt-1 text-lg font-semibold">Ya formas parte de {companyName}</h2>
        <p className="mt-1 text-sm text-white/70">Así te ayudará WORKFLOW 360 en tu día a día:</p>
      </div>
      <ul className="divide-y">
        {STEPS.map(({ Icon, title, text }) => (
          <li key={title} className="flex gap-3.5 px-5 py-3.5">
            <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
              <Icon className="size-4" aria-hidden />
            </span>
            <div>
              <p className="text-sm font-semibold">{title}</p>
              <p className="text-sm text-muted">{text}</p>
            </div>
          </li>
        ))}
      </ul>
      <form action={completeOnboarding} className="border-t p-4">
        <SubmitButton className="w-full" pendingLabel="Guardando…">
          Entendido, empezar
        </SubmitButton>
      </form>
    </Card>
  );
}

function MyDaySkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Cargando">
      <div className="h-4 w-48 animate-pulse rounded bg-surface-muted" />
      <div className="h-8 w-64 animate-pulse rounded bg-surface-muted" />
      <div className="h-72 animate-pulse rounded-2xl bg-surface-muted" />
      <div className="h-32 animate-pulse rounded-2xl bg-surface-muted" />
    </div>
  );
}
