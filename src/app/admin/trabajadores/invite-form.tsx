"use client";

import { Check, Copy } from "lucide-react";
import { useActionState, useState } from "react";
import { Field, FormMessage, SelectField, SubmitButton } from "@/components/ui/form";
import { Button } from "@/components/ui/primitives";
import { inviteMember, type InviteState } from "@/features/invitations/actions";

export function InviteForm({
  departments,
  managers,
}: {
  departments: { id: string; name: string }[];
  managers: { id: string; name: string }[];
}) {
  const [state, action] = useActionState<InviteState, FormData>(inviteMember, {});
  // key fuerza un formulario limpio tras cada invitación creada.
  return (
    <div className="space-y-4">
      {state.ok && state.link ? <InviteResult state={state} /> : null}
      <form key={state.link ?? "new"} action={action} className="space-y-4" noValidate>
        {!state.ok ? <FormMessage>{state.message}</FormMessage> : null}
        <Field label="Correo electrónico" name="email" type="email" autoComplete="off" required error={state.fieldErrors?.email} />
        <SelectField label="Rol" name="role" defaultValue="worker" error={state.fieldErrors?.role}>
          <option value="worker">Trabajador</option>
          <option value="manager">Responsable</option>
          <option value="admin">Administrador</option>
        </SelectField>
        {departments.length ? (
          <SelectField label="Departamento" name="departmentId" defaultValue="">
            <option value="">Sin departamento</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </SelectField>
        ) : null}
        {managers.length ? (
          <SelectField label="Responsable directo" name="managerId" defaultValue="">
            <option value="">Sin responsable directo</option>
            {managers.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </SelectField>
        ) : null}
        <SubmitButton className="w-full" pendingLabel="Creando invitación…">
          Crear invitación
        </SubmitButton>
      </form>
    </div>
  );
}

function InviteResult({ state }: { state: InviteState }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-3 rounded-[var(--radius-control)] border border-success/30 bg-success-soft p-3.5">
      <FormMessage ok>{state.message}</FormMessage>
      <div className="flex items-center gap-2">
        <input
          readOnly
          value={state.link}
          aria-label="Enlace de invitación"
          className="h-10 min-w-0 flex-1 rounded-lg border bg-surface px-3 text-xs text-muted"
          onFocus={(e) => e.currentTarget.select()}
        />
        <Button
          size="sm"
          variant="secondary"
          onClick={async () => {
            await navigator.clipboard.writeText(state.link ?? "");
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          }}
        >
          {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
          {copied ? "Copiado" : "Copiar"}
        </Button>
      </div>
      <p className="text-xs text-muted">Puedes compartir este enlace por WhatsApp o correo. Solo funciona para {state.email}.</p>
    </div>
  );
}
