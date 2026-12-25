import Link from "next/link";
import { Suspense } from "react";
import { LogOut, ShieldCheck, Smartphone } from "lucide-react";
import { Logo, LogoMark } from "@/components/brand/logo";
import { CompanySwitcher } from "@/components/company-switcher";
import { signOut } from "@/features/auth/actions";
import { requireAdminArea } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";
import { ROLE_LABELS } from "@/lib/roles";
import { SidebarNav } from "./sidebar-nav";

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <div className="flex min-h-dvh">
      {/* Sidebar escritorio */}
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col gap-5 overflow-y-auto bg-navy p-4 lg:flex print:hidden">
        <div className="px-2 pt-2">
          <Logo inverted />
        </div>
        <Suspense fallback={<div className="h-11 animate-pulse rounded-xl bg-white/5" />}>
          <SidebarCompany />
        </Suspense>
        <Suspense fallback={<div className="h-80 animate-pulse rounded-xl bg-white/5" />}>
          <SidebarNavWithRole />
        </Suspense>
        <div className="mt-auto">
          <Suspense fallback={null}>
            <SidebarUser />
          </Suspense>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Cabecera móvil/tablet */}
        <header className="space-y-3 bg-navy px-4 pb-3 pt-safe lg:hidden print:hidden">
          <div className="flex h-12 items-center gap-3">
            <LogoMark className="size-8" />
            <span className="text-sm font-bold tracking-[0.06em] text-white">
              WORKFLOW <span className="text-[#60A5FA]">360</span>
            </span>
            <form action={signOut} className="ml-auto">
              <button type="submit" className="grid size-10 place-items-center rounded-xl text-white/70 hover:bg-white/10" aria-label="Cerrar sesión">
                <LogOut className="size-4" aria-hidden />
              </button>
            </form>
          </div>
          <Suspense fallback={<div className="h-11 animate-pulse rounded-xl bg-white/5" />}>
            <SidebarCompany />
          </Suspense>
          <Suspense fallback={<div className="h-10 animate-pulse rounded-xl bg-white/5" />}>
            <SidebarNavWithRole orientation="horizontal" />
          </Suspense>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</main>
      </div>
    </div>
  );
}

async function SidebarCompany() {
  const ctx = await requireAdminArea();
  return (
    <CompanySwitcher
      tone="navy"
      activeId={ctx.active.companyId}
      options={ctx.memberships.map((m) => ({
        companyId: m.companyId,
        companyName: m.companyName,
        roleLabel: m.employeeId ? ROLE_LABELS[m.role] : "Superadministrador",
      }))}
    />
  );
}

async function SidebarUser() {
  const ctx = await requireAdminArea();
  return (
    <div className="space-y-1 border-t border-white/10 pt-4">
      {ctx.active.employeeId ? (
        <Link href="/app" className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-white/65 hover:bg-white/5 hover:text-white">
          <Smartphone className="size-[18px]" aria-hidden /> Mi espacio de trabajador
        </Link>
      ) : null}
      <Link href="/doble-factor" className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-white/65 hover:bg-white/5 hover:text-white">
        <ShieldCheck className="size-[18px]" aria-hidden /> Doble factor {ctx.mfa.enabled ? "· activado" : ""}
      </Link>
      <div className="flex items-center gap-3 px-3 py-2">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white/10 text-sm font-semibold text-white" aria-hidden>
          {(ctx.fullName || ctx.email)[0]?.toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-white">{ctx.fullName || ctx.email}</p>
          <p className="truncate text-xs text-white/50">{ctx.email}</p>
        </div>
        <form action={signOut}>
          <button type="submit" className="grid size-9 place-items-center rounded-lg text-white/60 hover:bg-white/10 hover:text-white" aria-label="Cerrar sesión">
            <LogOut className="size-4" aria-hidden />
          </button>
        </form>
      </div>
    </div>
  );
}

async function SidebarNavWithRole({ orientation }: { orientation?: "vertical" | "horizontal" }) {
  const ctx = await requireAdminArea();
  const supabase = await createClient();
  // RLS: el responsable solo cuenta las de su equipo.
  const { count } = await supabase
    .from("correction_requests")
    .select("id", { count: "exact", head: true })
    .eq("company_id", ctx.active.companyId)
    .eq("status", "pending")
    .neq("created_by", ctx.userId);
  return (
    <SidebarNav
      orientation={orientation}
      isAdmin={ctx.active.role === "admin"}
      isSuperadmin={ctx.isSuperadmin}
      pending={count ?? 0}
    />
  );
}
