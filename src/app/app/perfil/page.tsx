import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { Download, FileText, LogOut, MapPin } from "lucide-react";
import { CompanySwitcher } from "@/components/company-switcher";
import { InstallPrompt, PushToggle } from "@/components/pwa";
import { Card, CardHeader, buttonClass } from "@/components/ui/primitives";
import { ThemeSwitcher } from "@/components/ui/theme";
import { signOut } from "@/features/auth/actions";
import { requireWorkerArea } from "@/lib/auth/guards";
import { ROLE_LABELS } from "@/lib/roles";
import { ChangePasswordForm, ProfileForm } from "./profile-forms";

export const metadata: Metadata = { title: "Perfil" };

export default function ProfilePage() {
  return (
    <>
      <h1 className="mb-5 text-2xl font-bold tracking-tight">Perfil</h1>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-surface-muted" />}>
        <Profile />
      </Suspense>
    </>
  );
}

async function Profile() {
  const ctx = await requireWorkerArea();
  const initials = (ctx.fullName || ctx.email)
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");

  return (
    <div className="space-y-5">
      <Card className="flex items-center gap-4">
        <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-navy text-lg font-semibold text-white" aria-hidden>
          {initials}
        </span>
        <div className="min-w-0">
          <p className="truncate text-lg font-semibold">{ctx.fullName || ctx.email}</p>
          <p className="truncate text-sm text-muted">{ctx.email}</p>
        </div>
      </Card>

      <Card>
        <CardHeader title="Datos personales" />
        <ProfileForm fullName={ctx.fullName} email={ctx.email} />
      </Card>

      <Card>
        <CardHeader
          title="Empresa"
          description={ctx.memberships.length > 1 ? "Cambia la empresa con la que estás trabajando." : undefined}
        />
        <CompanySwitcher
          activeId={ctx.active.companyId}
          options={ctx.memberships.map((m) => ({
            companyId: m.companyId,
            companyName: m.companyName,
            roleLabel: ROLE_LABELS[m.role],
          }))}
        />
      </Card>

      <InstallPrompt />

      <Card>
        <CardHeader title="Notificaciones en el móvil" description="Avisos de tareas, recordatorios y correcciones aunque no tengas la app abierta." />
        <PushToggle />
      </Card>

      <Card>
        <CardHeader title="Mis datos" description="Tienes derecho a acceder a tus registros y documentos." />
        <ul className="divide-y text-sm font-medium">
          <li>
            <Link href="/app/documentos" className="flex items-center gap-3 py-3 hover:text-primary">
              <FileText className="size-4 text-muted" aria-hidden /> Mis documentos
            </Link>
          </li>
          <li>
            <Link href="/app/ubicaciones" className="flex items-center gap-3 py-3 hover:text-primary">
              <MapPin className="size-4 text-muted" aria-hidden /> Mis ubicaciones
            </Link>
          </li>
          <li>
            <a href="/app/jornada/csv" className="flex items-center gap-3 py-3 hover:text-primary">
              <Download className="size-4 text-muted" aria-hidden /> Descargar mi registro horario de este mes (CSV)
            </a>
          </li>
        </ul>
      </Card>

      <Card>
        <CardHeader title="Apariencia" description="El tema se guarda en este dispositivo." />
        <ThemeSwitcher />
      </Card>

      <Card>
        <CardHeader title="Seguridad" description="Cambia tu contraseña de acceso." />
        <ChangePasswordForm />
        <Link href="/doble-factor" className="mt-4 flex items-center justify-between rounded-xl border px-4 py-3 text-sm font-medium hover:bg-surface-muted">
          Verificación en dos pasos
          <span className={ctx.mfa.enabled ? "text-success" : "text-muted"}>{ctx.mfa.enabled ? "Activada" : "Desactivada"}</span>
        </Link>
      </Card>

      <form action={signOut}>
        <button type="submit" className={buttonClass("secondary", "md", "w-full text-danger")}>
          <LogOut className="size-4" aria-hidden /> Cerrar sesión
        </button>
      </form>
    </div>
  );
}
