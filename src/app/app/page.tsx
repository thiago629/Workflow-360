import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight, Bell, Building2, CalendarDays, Clock3, LayoutDashboard, MapPin } from "lucide-react";
import { LiveClock } from "@/components/live-clock";
import { Badge, Card, buttonClass } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/form";
import { completeOnboarding } from "@/features/auth/actions";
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

  return (
    <div className="space-y-5">
      <section>
        <p className="text-sm text-muted">
          <LiveClock />
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">
          {greeting()}, {name}
        </h1>
      </section>

      {!ctx.onboardingCompleted ? <Welcome companyName={ctx.active.companyName} /> : null}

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
      <div className="h-20 animate-pulse rounded-2xl bg-surface-muted" />
    </div>
  );
}
