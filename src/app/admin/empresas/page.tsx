import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PageHeader, PageSkeleton } from "@/components/ui/page-header";
import { Badge, Card, CardHeader } from "@/components/ui/primitives";
import { CompanyStatusButton, NewCompanyForm } from "@/features/admin/admin-forms";
import { TIMEZONE_LABELS } from "@/features/admin/constants";
import { requireAdminArea } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Empresas" };

export default function CompaniesPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Empresas" description="Organizaciones y empresas de la plataforma." />
      <Suspense fallback={<PageSkeleton />}>
        <Companies />
      </Suspense>
    </div>
  );
}

async function Companies() {
  const ctx = await requireAdminArea();
  if (!ctx.isSuperadmin) redirect("/admin");
  const supabase = await createClient();
  const [{ data: orgs }, { data: companies }, { data: employees }] = await Promise.all([
    supabase.from("organizations").select("id, name, plan, max_employees").order("name"),
    supabase.from("companies").select("id, organization_id, name, status, timezone, created_at").order("name"),
    supabase.from("employees").select("company_id").eq("status", "active"),
  ]);
  const counts = new Map<string, number>();
  for (const e of employees ?? []) counts.set(e.company_id, (counts.get(e.company_id) ?? 0) + 1);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="space-y-6">
        {(orgs ?? []).map((o) => {
          const list = (companies ?? []).filter((c) => c.organization_id === o.id);
          return (
            <Card key={o.id}>
              <CardHeader title={o.name} description={`${list.length} ${list.length === 1 ? "empresa" : "empresas"}${o.max_employees ? ` · máx. ${o.max_employees} personas` : ""}`} />
              <ul className="divide-y">
                {list.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">
                        {c.name} {c.status === "active" ? <Badge tone="success">Activa</Badge> : <Badge>Desactivada</Badge>}
                      </p>
                      <p className="text-xs text-muted">
                        {counts.get(c.id) ?? 0} personas activas · {TIMEZONE_LABELS[c.timezone as keyof typeof TIMEZONE_LABELS] ?? c.timezone}
                      </p>
                    </div>
                    <CompanyStatusButton id={c.id} status={c.status as "active" | "inactive"} name={c.name} />
                  </li>
                ))}
                {list.length === 0 ? <li className="py-3 text-sm text-muted">Sin empresas.</li> : null}
              </ul>
            </Card>
          );
        })}
      </div>
      <Card>
        <CardHeader title="Nueva empresa" description="Después, cámbiate a ella e invita a su administrador desde Trabajadores." />
        <NewCompanyForm organizations={(orgs ?? []).map((o) => ({ id: o.id, name: o.name }))} />
      </Card>
    </div>
  );
}
