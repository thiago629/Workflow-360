"use client";

import { Download, FileText, Loader2, Trash2 } from "lucide-react";
import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { Field, FormMessage, SelectField, SubmitButton } from "@/components/ui/form";
import { Badge, buttonClass } from "@/components/ui/primitives";
import { idle } from "@/lib/action-result";
import type { FormState } from "@/lib/validation";
import { deleteDocument, uploadDocument } from "./actions";
import { ALLOWED_TYPES, DOCUMENT_CATEGORIES, MAX_DOCUMENT_BYTES, formatBytes } from "./constants";

export function UploadDocumentForm({ people, allowCompanyWide }: { people: { id: string; name: string }[]; allowCompanyWide: boolean }) {
  const [state, action] = useActionState<FormState, FormData>(uploadDocument, {});
  const [clientError, setClientError] = useState<string>();
  const v = state.values ?? {};
  const fe = state.fieldErrors ?? {};
  return (
    <form action={action} key={state.at ?? "doc"} className="space-y-4">
      <FormMessage ok={state.ok}>{state.message}</FormMessage>
      <Field label="Título" name="title" required maxLength={160} defaultValue={v.title} error={fe.title} placeholder="Nómina de diciembre" />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label="Categoría" name="category" defaultValue={v.category ?? "other"} error={fe.category}>
          {Object.entries(DOCUMENT_CATEGORIES).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </SelectField>
        <SelectField label="Para" name="employee" defaultValue={v.employee ?? (allowCompanyWide ? "" : people[0]?.id)} error={fe.employee}>
          {allowCompanyWide ? <option value="">Toda la empresa</option> : null}
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </SelectField>
      </div>
      <Field
        label="Archivo"
        name="file"
        type="file"
        required
        accept={Object.keys(ALLOWED_TYPES).join(",")}
        error={clientError ?? fe.file}
        hint="PDF, JPG, PNG, Word o Excel. Máximo 4 MB. Se guarda en almacenamiento privado."
        onChange={(e) => {
          const f = e.currentTarget.files?.[0];
          setClientError(f && f.size > MAX_DOCUMENT_BYTES ? "Máximo 4 MB" : undefined);
        }}
      />
      <SubmitButton pendingLabel="Subiendo…">Subir documento</SubmitButton>
    </form>
  );
}

function DeleteDoc() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={buttonClass("danger", "sm")}>
      {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null} Borrar
    </button>
  );
}

export function DocumentItem({
  doc,
}: {
  doc: { id: string; title: string; category: string; size: number; type: string; when: string; owner: string; canDelete: boolean };
}) {
  const [state, action] = useActionState(deleteDocument, idle);
  const [confirm, setConfirm] = useState(false);
  if (state.ok) return null;
  return (
    <li className="flex flex-wrap items-center gap-3 py-3">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
        <FileText className="size-5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 font-medium [overflow-wrap:anywhere]">{doc.title}</p>
        <p className="text-xs text-muted">
          <Badge>{DOCUMENT_CATEGORIES[doc.category as keyof typeof DOCUMENT_CATEGORIES] ?? doc.category}</Badge> {doc.owner} ·{" "}
          {ALLOWED_TYPES[doc.type]?.label ?? ""} {formatBytes(doc.size)} · {doc.when}
        </p>
      </div>
      <div className="flex items-center gap-2">
        <a href={`/documentos/${doc.id}`} className={buttonClass("secondary", "sm")}>
          <Download className="size-4" aria-hidden /> Descargar
        </a>
        {doc.canDelete ? (
          confirm ? (
            <form action={action} className="flex gap-2">
              <input type="hidden" name="id" value={doc.id} />
              <button type="button" onClick={() => setConfirm(false)} className={buttonClass("ghost", "sm")}>
                Cancelar
              </button>
              <DeleteDoc />
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setConfirm(true)}
              aria-label={`Borrar ${doc.title}`}
              className="grid size-9 place-items-center rounded-lg text-muted hover:bg-danger-soft hover:text-danger"
            >
              <Trash2 className="size-4" aria-hidden />
            </button>
          )
        ) : null}
      </div>
      {state.message && !state.ok ? <p className="w-full text-right text-xs text-danger">{state.message}</p> : null}
    </li>
  );
}
