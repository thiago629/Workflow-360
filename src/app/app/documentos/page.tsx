import type { Metadata } from "next";
import { Suspense } from "react";
import { FileText } from "lucide-react";
import { EmptyState, PageSkeleton } from "@/components/ui/page-header";
import { Card, CardHeader } from "@/components/ui/primitives";
import { DocumentItem } from "@/features/documents/document-ui";
import { getDocuments } from "@/features/documents/queries";
import { requireWorkerArea } from "@/lib/auth/guards";
import { currentTimeMs, dateKey, formatWhen } from "@/lib/time";

export const metadata: Metadata = { title: "Mis documentos" };

export default function MyDocumentsPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold tracking-tight">Mis documentos</h1>
      <Suspense fallback={<PageSkeleton />}>
        <MyDocuments />
      </Suspense>
    </div>
  );
}

async function MyDocuments() {
  const ctx = await requireWorkerArea();
  const tz = ctx.active.timezone;
  const today = dateKey(new Date(currentTimeMs()), tz);
  const docs = await getDocuments(ctx.active.companyId, { onlyMine: ctx.active.employeeId });
  return (
    <Card>
      <CardHeader title="Documentos para ti y de la empresa" description="Los enlaces de descarga caducan al minuto." />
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
                owner: d.employee_id ? "Personal" : "Empresa",
                canDelete: false,
              }}
            />
          ))}
        </ul>
      ) : (
        <EmptyState icon={<FileText className="size-6" aria-hidden />} title="No tienes documentos" text="Cuando tu empresa te envíe una nómina o un contrato aparecerá aquí." />
      )}
    </Card>
  );
}
