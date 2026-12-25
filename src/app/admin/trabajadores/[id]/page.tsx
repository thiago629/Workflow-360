import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import { PageSkeleton } from "@/components/ui/page-header";
import { Badge, Card, CardHeader } from "@/components/ui/primitives";
import { EmployeeForm } from "@/features/admin/admin-forms";
import { ResetMfaButton } from "@/features/mfa/mfa-ui";
import { createClient } from "@/lib/supabase/server";
import { getDepartments, getTeam } from "@/features/team/queries";
import { isUuid } from "@/lib/action-result";
import { requireAdminArea } from "@/lib/auth/guards";
import { ROLE_LABELS } from "@/lib/roles";

export const metadata: Metadata = { title: "Editar persona" };

export default function EmployeePage(props: PageProps<"/admin/trabajadores/[id]">) {
  return (
    <div className="space-y-6">
      <Link href="/admin/trabajadores" className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Trabajadores
      </Link>
      <Suspense fallback={<PageSkeleton />}>
        <Employee params={props.params} searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

async function Employee({
  params,
  searchParams,
}: {
  params: PageProps<"/admin/trabajadores/[id]">["params"];
  searchParams: PageProps<"/admin/trabajadores/[id]">["searchParams"];
}) {
  const { id } = await params;
  const { mfa } = await searchParams;
  if (!isUuid(id)) notFound();
  const ctx = await requireAdminArea();
  const [team, departments] = await Promise.all([getTeam(ctx.active.companyId), getDepartments(ctx.active.companyId)]);
  const person = team.find((m) => m.employeeId === id);
  if (!person) notFound();
  const canEdit = ctx.active.role === "admin" || ctx.isSuperadmin;
  const isSelf = person.userId === ctx.userId;
  let mfaEnabled: boolean | null = null;
  if (canEdit && person.userId && !isSelf) {
    const supabase = await createClient();
    const { data } = await supabase.rpc("employee_mfa_enabled", { p_employee_id: person.employeeId });
    mfaEnabled = data === true;
  }
  const managers = team.filter((m) => m.status === "active" && m.role !== "worker").map((m) => ({ id: m.employeeId, name: m.name }));

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <Card>
        <CardHeader title={person.name} description={person.email} />
        {canEdit ? (
          <EmployeeForm
            initial={{
              id: person.employeeId,
              role: person.role,
              departmentId: person.departmentId ?? "",
              managerId: person.managerId ?? "",
              jobTitle: person.jobTitle ?? "",
              status: person.status,
            }}
            departments={departments.map((d) => ({ id: d.id, name: d.name }))}
            managers={managers}
          />
        ) : (
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div><dt className="text-muted">Rol</dt><dd className="font-medium">{ROLE_LABELS[person.role]}</dd></div>
            <div><dt className="text-muted">Departamento</dt><dd className="font-medium">{person.departmentName ?? "—"}</dd></div>
            <div><dt className="text-muted">Puesto</dt><dd className="font-medium">{person.jobTitle ?? "—"}</dd></div>
            <div><dt className="text-muted">Estado</dt><dd>{person.status === "active" ? <Badge tone="success">Activa</Badge> : <Badge>Desactivada</Badge>}</dd></div>
          </dl>
        )}
      </Card>
      <div className="space-y-6">
      {mfaEnabled !== null ? (
        <Card>
          <CardHeader
            title="Doble factor"
            description={mfaEnabled ? "Activado: entra con contraseña y un código de su móvil." : "No lo tiene activado."}
          />
          {mfa === "restablecido" && !mfaEnabled ? (
            <p role="status" className="mb-3 rounded-xl bg-success-soft p-3 text-sm text-success">
              Doble factor restablecido. La próxima vez entrará solo con su contraseña y podrá activarlo de nuevo.
            </p>
          ) : null}
          {mfaEnabled ? (
            <ResetMfaButton employeeId={person.employeeId} name={person.name} />
          ) : (
            <p className="text-sm text-muted">Puede activarlo desde su perfil, en «Verificación en dos pasos».</p>
          )}
        </Card>
      ) : null}
      <Card>
        <CardHeader title="Accesos rápidos" />
        <ul className="space-y-2 text-sm font-medium">
          <li><Link className="text-primary hover:underline" href={`/admin/control-horario?persona=${person.employeeId}`}>Registro horario</Link></li>
          <li><Link className="text-primary hover:underline" href={`/admin/tareas?persona=${person.employeeId}`}>Tareas</Link></li>
          <li><Link className="text-primary hover:underline" href={`/admin/ubicaciones?persona=${person.employeeId}`}>Ubicaciones</Link></li>
          <li><Link className="text-primary hover:underline" href={`/admin/documentos?persona=${person.employeeId}`}>Documentos</Link></li>
        </ul>
      </Card>
      </div>
    </div>
  );
}
