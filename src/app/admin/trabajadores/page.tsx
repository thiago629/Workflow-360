import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Clock, Users, X } from "lucide-react";
import { Badge, Card, CardHeader } from "@/components/ui/primitives";
import { revokeInvitation } from "@/features/invitations/actions";
import { requireAdminArea } from "@/lib/auth/guards";
import { ROLE_LABELS } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { InviteForm } from "./invite-form";

export const metadata: Metadata = { title: "Trabajadores" };

function isPast(iso: string): boolean {
  return new Date(iso).getTime() < new Date().getTime();
}

export default function WorkersPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Trabajadores</h1>
        <p className="mt-1 text-sm text-muted">Personas de la empresa activa e invitaciones pendientes.</p>
      </div>
      <Suspense fallback={<div className="h-80 animate-pulse rounded-2xl bg-surface" />}>
        <Workers />
      </Suspense>
    </div>
  );
}

type EmployeeRow = {
  id: string;
  user_id: string;
  role: string;
  status: "active" | "inactive";
  job_title: string | null;
  department: { name: string } | null;
};

async function Workers() {
  const ctx = await requireAdminArea();
  const supabase = await createClient();
  const companyId = ctx.active.companyId;
  const isAdmin = ctx.active.role === "admin";

  const [{ data: employees }, { data: departments }, { data: invitations }] = await Promise.all([
    supabase
      .from("employees")
      .select("id, user_id, role, status, job_title, department:departments!employees_department_id_company_id_fkey(name)")
      .eq("company_id", companyId)
      .order("created_at")
      .returns<EmployeeRow[]>(),
    supabase.from("departments").select("id, name").eq("company_id", companyId).order("name"),
    isAdmin
      ? supabase
          .from("invitations")
          .select("id, email, role, expires_at, created_at")
          .eq("company_id", companyId)
          .is("accepted_at", null)
          .is("revoked_at", null)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [] as { id: string; email: string; role: string; expires_at: string }[] }),
  ]);

  const userIds = (employees ?? []).map((e) => e.user_id);
  const { data: profiles } = userIds.length
    ? await supabase.from("profiles").select("id, full_name, email").in("id", userIds)
    : { data: [] as { id: string; full_name: string; email: string | null }[] };
  const profileById = new Map((profiles ?? []).map((p) => [p.id, p]));
  const managers = (employees ?? [])
    .filter((e) => e.status === "active" && (e.role === "manager" || e.role === "admin"))
    .map((e) => ({ id: e.id, name: profileById.get(e.user_id)?.full_name || profileById.get(e.user_id)?.email || "—" }));
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
      <Card className="p-0">
        <div className="p-5 pb-0">
          <CardHeader
            title={isAdmin ? "Personas" : "Tu equipo"}
            description={`${employees?.length ?? 0} ${employees?.length === 1 ? "persona" : "personas"}`}
          />
        </div>
        {employees?.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="border-y bg-surface-muted text-left text-xs font-semibold uppercase tracking-wide text-muted">
                  <th scope="col" className="px-5 py-2.5">Nombre</th>
                  <th scope="col" className="px-3 py-2.5">Rol</th>
                  <th scope="col" className="px-3 py-2.5">Departamento</th>
                  <th scope="col" className="px-5 py-2.5">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {employees.map((e) => {
                  const p = profileById.get(e.user_id);
                  return (
                    <tr key={e.id} className="transition-colors hover:bg-surface-muted/60">
                      <td className="px-5 py-3">
                        <Link href={`/admin/trabajadores/${e.id}`} className="font-medium hover:text-primary hover:underline">
                          {p?.full_name || "Sin nombre"}
                        </Link>
                        <p className="text-xs text-muted">{p?.email}{e.job_title ? ` · ${e.job_title}` : ""}</p>
                      </td>
                      <td className="px-3 py-3">{ROLE_LABELS[e.role]}</td>
                      <td className="px-3 py-3 text-muted">{e.department?.name ?? "—"}</td>
                      <td className="px-5 py-3">
                        {e.status === "active" ? <Badge tone="success">Activa</Badge> : <Badge>Desactivada</Badge>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="flex flex-col items-center px-5 py-12 text-center">
            <span className="grid size-12 place-items-center rounded-2xl bg-surface-muted text-muted">
              <Users className="size-6" aria-hidden />
            </span>
            <p className="mt-3 font-medium">Todavía no hay personas</p>
            <p className="text-sm text-muted">{isAdmin ? "Invita a la primera persona de tu equipo." : "No tienes personas asignadas."}</p>
          </div>
        )}
      </Card>

      {isAdmin ? (
        <div className="space-y-6">
          <Card id="invitar" className="scroll-mt-6">
            <CardHeader title="Invitar persona" description="Recibirá un enlace para crear su cuenta (válido 7 días)." />
            <InviteForm departments={departments ?? []} managers={managers} />
          </Card>

          <Card>
            <CardHeader title="Invitaciones pendientes" />
            {invitations?.length ? (
              <ul className="divide-y">
                {invitations.map((i) => {
                  const expired = isPast(i.expires_at);
                  return (
                    <li key={i.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{i.email}</p>
                        <p className="flex items-center gap-1 text-xs text-muted">
                          <Clock className="size-3" aria-hidden />
                          {ROLE_LABELS[i.role]} ·{" "}
                          {expired
                            ? "Caducada"
                            : `Caduca el ${new Date(i.expires_at).toLocaleDateString("es-ES", { day: "numeric", month: "short", timeZone: "Europe/Madrid" })}`}
                        </p>
                      </div>
                      <form action={revokeInvitation}>
                        <input type="hidden" name="invitationId" value={i.id} />
                        <button
                          type="submit"
                          className="grid size-9 place-items-center rounded-lg text-muted hover:bg-danger-soft hover:text-danger"
                          aria-label={`Anular invitación de ${i.email}`}
                          title="Anular invitación"
                        >
                          <X className="size-4" aria-hidden />
                        </button>
                      </form>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-muted">No hay invitaciones pendientes.</p>
            )}
          </Card>
        </div>
      ) : null}
    </div>
  );
}
