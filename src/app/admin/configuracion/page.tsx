import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PageHeader, PageSkeleton } from "@/components/ui/page-header";
import { Card, CardHeader } from "@/components/ui/primitives";
import { CompanyForm, DeleteDepartmentButton, DepartmentForm } from "@/features/admin/admin-forms";
import { getDepartments, getTeam } from "@/features/team/queries";
import { requireAdminArea } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";
import { currentTimeMs, dateKey, formatWhen } from "@/lib/time";

export const metadata: Metadata = { title: "Configuración" };

export default function SettingsPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Configuración" description="Datos de la empresa, departamentos y registro de cambios." />
      <Suspense fallback={<PageSkeleton />}>
        <Settings />
      </Suspense>
    </div>
  );
}

const ACTION_LABELS: Record<string, string> = {
  "companies.update": "Datos de empresa modificados",
  "companies.insert": "Empresa creada",
  "departments.insert": "Departamento creado",
  "departments.update": "Departamento modificado",
  "departments.delete": "Departamento borrado",
  "employees.update": "Persona modificada",
  "invitation.created": "Invitación enviada",
  "invitation.revoked": "Invitación anulada",
  "invitation.accepted": "Invitación aceptada",
  "correction.approved": "Corrección aprobada",
  "correction.rejected": "Corrección rechazada",
  "announcement.sent": "Comunicado enviado",
  "report.exported": "Informe exportado",
  "documents.insert": "Documento subido",
  "documents.delete": "Documento borrado",
  "auth.login": "Inicio de sesión",
  "auth.logout": "Cierre de sesión",
  "auth.mfa_enabled": "Doble factor activado",
  "auth.mfa_disabled": "Doble factor desactivado",
  "auth.mfa_verified": "Inicio de sesión con doble factor",
  "auth.mfa_reset": "Doble factor restablecido por un administrador",
  "auth.mfa_recovery_generated": "Códigos de recuperación generados",
  "auth.mfa_recovery_used": "Entrada con código de recuperación",
  "auth.mfa_recovery_failed": "Código de recuperación incorrecto",
};

async function Settings() {
  const ctx = await requireAdminArea();
  if (ctx.active.role !== "admin" && !ctx.isSuperadmin) redirect("/admin");
  const supabase = await createClient();
  const companyId = ctx.active.companyId;
  const tz = ctx.active.timezone;
  const today = dateKey(new Date(currentTimeMs()), tz);

  const [{ data: company }, departments, team, { data: audit }] = await Promise.all([
    supabase.from("companies").select("name, legal_name, tax_id, timezone, settings").eq("id", companyId).single(),
    getDepartments(companyId),
    getTeam(companyId),
    supabase
      .from("audit_logs")
      .select("id, occurred_at, actor_id, action, entity_type, metadata")
      .eq("company_id", companyId)
      .order("occurred_at", { ascending: false })
      .limit(30),
  ]);
  if (!company) throw new Error("No se pudo cargar la empresa");
  const byEmp = new Map(team.map((m) => [m.employeeId, m.name]));
  const byUser = new Map(team.map((m) => [m.userId, m.name]));
  const counts = new Map<string, number>();
  for (const m of team) if (m.departmentId) counts.set(m.departmentId, (counts.get(m.departmentId) ?? 0) + 1);
  const managers = team.filter((m) => m.status === "active" && m.role !== "worker").map((m) => ({ id: m.employeeId, name: m.name }));
  const settings = (company.settings ?? {}) as Record<string, unknown>;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-2">
      <Card>
        <CardHeader title="Empresa" description="Se usa en informes y para calcular los días según la zona horaria." />
        <CompanyForm
          initial={{
            name: company.name,
            legalName: company.legal_name ?? "",
            taxId: company.tax_id ?? "",
            timezone: company.timezone,
            openSessionHours: Number(settings.open_session_alert_hours ?? 12),
            requireMfa: settings.require_mfa_admins === true,
          }}
        />
      </Card>

      <Card>
        <CardHeader title="Departamentos" description={`${departments.length} ${departments.length === 1 ? "departamento" : "departamentos"}`} />
        <DepartmentForm managers={managers} />
        {departments.length ? (
          <ul className="mt-4 divide-y border-t">
            {departments.map((d) => (
              <li key={d.id} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{d.name}</p>
                  <p className="text-xs text-muted">
                    {counts.get(d.id) ?? 0} personas
                    {d.manager_employee_id ? ` · Responsable: ${byEmp.get(d.manager_employee_id) ?? "—"}` : ""}
                  </p>
                </div>
                <DeleteDepartmentButton id={d.id} name={d.name} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 text-sm text-muted">Aún no hay departamentos.</p>
        )}
      </Card>

      <Card className="xl:col-span-2">
        <CardHeader title="Registro de actividad" description="Últimos 30 cambios. No se puede editar ni borrar." />
        {audit?.length ? (
          <ul className="divide-y text-sm">
            {audit.map((a) => {
              const changes = (a.metadata as { changes?: Record<string, unknown> })?.changes;
              return (
                <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5">
                  <span>
                    <strong className="font-medium">{ACTION_LABELS[a.action] ?? a.action}</strong>
                    {changes ? <span className="text-muted"> · {Object.keys(changes).join(", ")}</span> : null}
                  </span>
                  <span className="text-xs text-muted">
                    {a.actor_id ? byUser.get(a.actor_id) ?? (a.actor_id === ctx.userId ? "Tú" : "Otra persona") : "Sistema"} · {formatWhen(a.occurred_at, today, tz)}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted">Sin actividad registrada.</p>
        )}
      </Card>
    </div>
  );
}
