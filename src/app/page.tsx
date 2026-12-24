import { CheckCircle2, CircleDashed, Clock3, Database, KeyRound, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Badge, Card, CardHeader } from "@/components/ui/primitives";
import { ThemeSwitcher } from "@/components/ui/theme";
import { getPublicEnv } from "@/lib/env";

/**
 * Página de estado de la instalación. Muestra el estado real del proyecto;
 * se sustituirá por el acceso (login) cuando Supabase esté conectado (Fase B).
 */
export default function Home() {
  const supabaseReady = getPublicEnv() !== null;

  const items = [
    {
      Icon: Database,
      title: "Esquema de base de datos",
      detail: "Multiempresa, roles, registro horario inmutable, RLS. Probado con 23 pruebas automáticas.",
      state: "done" as const,
    },
    {
      Icon: KeyRound,
      title: "Conexión con Supabase",
      detail: supabaseReady
        ? "Variables públicas configuradas."
        : "Pendiente: faltan NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.",
      state: supabaseReady ? ("done" as const) : ("pending" as const),
    },
    {
      Icon: ShieldCheck,
      title: "Acceso, invitaciones y permisos",
      detail: "Fase B — inicio de sesión, recuperación de contraseña y alta por invitación.",
      state: "next" as const,
    },
    {
      Icon: Clock3,
      title: "App del trabajador y panel de administración",
      detail: "Fases C y D — se construyen sobre la base ya probada.",
      state: "next" as const,
    },
  ];

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-5 py-10 sm:py-16">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <Logo />
        <ThemeSwitcher />
      </header>

      <section className="rounded-[var(--radius-card)] bg-navy p-8 text-white shadow-[var(--shadow-pop)] sm:p-10">
        <p className="text-xs font-semibold tracking-[0.2em] text-white/60">WORKFORCE MANAGEMENT PLATFORM</p>
        <h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
          Una plataforma. Todas tus empresas. <span className="text-[#60A5FA]">Todo organizado.</span>
        </h1>
        <p className="mt-4 max-w-xl text-sm leading-relaxed text-white/70">
          Registro horario, agenda, ubicaciones, tareas y recordatorios para los equipos; gestión
          multiempresa, informes y permisos para la dirección.
        </p>
      </section>

      <Card>
        <CardHeader title="Estado de la instalación" description="Información real del proyecto en este entorno." />
        <ul className="divide-y">
          {items.map(({ Icon, title, detail, state }) => (
            <li key={title} className="flex items-start gap-4 py-4 first:pt-0 last:pb-0">
              <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl bg-surface-muted text-muted">
                <Icon className="size-4.5" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-semibold">{title}</p>
                  {state === "done" ? (
                    <Badge tone="success">
                      <CheckCircle2 className="size-3" aria-hidden /> Listo
                    </Badge>
                  ) : state === "pending" ? (
                    <Badge tone="warning">Requiere configuración</Badge>
                  ) : (
                    <Badge>
                      <CircleDashed className="size-3" aria-hidden /> Próxima fase
                    </Badge>
                  )}
                </div>
                <p className="mt-1 text-sm text-muted [overflow-wrap:anywhere]">{detail}</p>
              </div>
            </li>
          ))}
        </ul>
      </Card>
    </main>
  );
}
