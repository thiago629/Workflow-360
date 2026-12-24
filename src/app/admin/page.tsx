import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Building2, MailPlus, UserCheck, Users } from "lucide-react";
import { Card, buttonClass } from "@/components/ui/primitives";
import { requireAdminArea } from "@/lib/auth/guards";
import { firstName } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Panel" };

export default function AdminHome() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Dashboard />
    </Suspense>
  );
}

async function Dashboard() {
  const ctx = await requireAdminArea();
  const supabase = await createClient();
  const companyId = ctx.active.companyId;
  const isAdmin = ctx.active.role === "admin";

  // Todos los recuentos pasan por RLS: un responsable solo cuenta a su equipo.
  const [active, inactive, invitations] = await Promise.all([
    supabase.from("employees").select("id", { count: "exact", head: true }).eq("company_id", companyId).eq("status", "active"),
    supabase.from("employees").select("id", { count: "exact", head: true }).eq("company_id", companyId).eq("status", "inactive"),
    isAdmin
      ? supabase
          .from("invitations")
          .select("id", { count: "exact", head: true })
          .eq("company_id", companyId)
          .is("accepted_at", null)
          .is("revoked_at", null)
          .gt("expires_at", new Date().toISOString())
      : Promise.resolve({ count: null }),
  ]);
  const adminCompanies = ctx.memberships.filter((m) => m.role === "admin").length;

  const stats = [
    { label: isAdmin ? "Personas activas" : "Personas en tu equipo", value: active.count ?? 0, Icon: UserCheck, tone: "text-success bg-success-soft" },
    { label: "Cuentas desactivadas", value: inactive.count ?? 0, Icon: Users, tone: "text-muted bg-surface-muted" },
    ...(isAdmin ? [{ label: "Invitaciones pendientes", value: invitations.count ?? 0, Icon: MailPlus, tone: "text-warning bg-warning-soft" }] : []),
    ...(adminCompanies > 1 ? [{ label: "Empresas que gestionas", value: adminCompanies, Icon: Building2, tone: "text-primary bg-primary-soft" }] : []),
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted">{ctx.active.companyName}</p>
          <h1 className="text-2xl font-bold tracking-tight">Hola, {firstName(ctx.fullName, ctx.email)}</h1>
        </div>
        {isAdmin ? (
          <Link href="/admin/trabajadores#invitar" className={buttonClass("primary")}>
            <MailPlus className="size-4" aria-hidden /> Invitar persona
          </Link>
        ) : null}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map(({ label, value, Icon, tone }) => (
          <Card key={label} className="flex items-center gap-4">
            <span className={`grid size-11 shrink-0 place-items-center rounded-xl ${tone}`}>
              <Icon className="size-5" aria-hidden />
            </span>
            <div>
              <p className="text-2xl font-bold tabular-nums">{value}</p>
              <p className="text-sm text-muted">{label}</p>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Cargando">
      <div className="h-12 w-64 animate-pulse rounded-xl bg-surface" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-[84px] animate-pulse rounded-2xl bg-surface" />
        ))}
      </div>
    </div>
  );
}
