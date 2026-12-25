import type { Metadata } from "next";
import { Suspense } from "react";
import { FileText } from "lucide-react";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/ui/page-header";
import { PersonFilter } from "@/components/ui/person-filter";
import { Card, CardHeader } from "@/components/ui/primitives";
import { DocumentItem, UploadDocumentForm } from "@/features/documents/document-ui";
import { getDocuments } from "@/features/documents/queries";
import { getTeam } from "@/features/team/queries";
import { isUuid } from "@/lib/action-result";
import { requireAdminArea } from "@/lib/auth/guards";
import { currentTimeMs, dateKey, formatWhen } from "@/lib/time";

export const metadata: Metadata = { title: "Documentos" };

export default function AdminDocumentsPage(props: PageProps<"/admin/documentos">) {
  return (
    <div className="space-y-6">
      <PageHeader title="Documentos" description="Nóminas, contratos y normativa. Solo los ve la persona destinataria y quien la gestiona." />
      <Suspense fallback={<PageSkeleton />}>
        <Documents searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

async function Documents({ searchParams }: { searchParams: PageProps<"/admin/documentos">["searchParams"] }) {
  const ctx = await requireAdminArea();
  const params = await searchParams;
  const tz = ctx.active.timezone;
  const today = dateKey(new Date(currentTimeMs()), tz);
  const person = typeof params.persona === "string" && isUuid(params.persona) ? params.persona : undefined;
  const isAdmin = ctx.active.role === "admin" || ctx.isSuperadmin;
  const [team, docs] = await Promise.all([getTeam(ctx.active.companyId), getDocuments(ctx.active.companyId, { employeeId: person })]);
  const names = new Map(team.map((m) => [m.employeeId, m.name]));
  const targets = team.filter((m) => m.status === "active" && (isAdmin || m.employeeId !== ctx.active.employeeId)).map((m) => ({ id: m.employeeId, name: m.name }));

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
      <div className="space-y-6">
        <Card>
          <PersonFilter action="/admin/documentos" people={team.map((m) => ({ id: m.employeeId, name: m.name, inactive: m.status === "inactive" }))} value={person} />
        </Card>
        <Card>
          <CardHeader title="Documentos" description={`${docs.length} ${docs.length === 1 ? "documento" : "documentos"}`} />
          {docs.length ? (
            <ul className="divide-y">
              {docs.map((d) => (
                <DocumentItem
                  key={d.id}
                  doc={{
                    id: d.id,
                    title: d.title,
                    category: d.category,
                    size: d.size_bytes,
                    type: d.mime_type,
                    when: formatWhen(d.created_at, today, tz),
                    owner: d.employee_id ? (names.get(d.employee_id) ?? "Persona") : "Toda la empresa",
                    canDelete: isAdmin,
                  }}
                />
              ))}
            </ul>
          ) : (
            <EmptyState icon={<FileText className="size-6" aria-hidden />} title="Sin documentos" text="Sube el primero con el formulario." />
          )}
        </Card>
      </div>
      <Card>
        <CardHeader title="Subir documento" />
        {targets.length || isAdmin ? (
          <UploadDocumentForm people={targets} allowCompanyWide={isAdmin} />
        ) : (
          <p className="text-sm text-muted">No tienes personas a tu cargo a las que enviar documentos.</p>
        )}
      </Card>
    </div>
  );
}
