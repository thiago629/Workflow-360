"use client";

import { useActionState, useState } from "react";
import { Field, FormMessage, SubmitButton, TextAreaField } from "@/components/ui/form";
import { buttonClass } from "@/components/ui/primitives";
import type { FormState } from "@/lib/validation";
import { cancelCorrection, requestCorrection } from "./actions";
import { idle } from "@/lib/action-result";
import { Loader2 } from "lucide-react";
import { useFormStatus } from "react-dom";

export type CorrectionTarget = {
  sessionId: string | null;
  date: string;
  start: string;
  end: string;
  label: string;
};

export function CorrectionForm({ target, maxDate, buttonLabel }: { target: CorrectionTarget; maxDate: string; buttonLabel: string }) {
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState<FormState, FormData>(requestCorrection, {});
  const v = state.values ?? {};
  const fe = state.fieldErrors ?? {};

  if (state.ok) return <FormMessage ok>{state.message}</FormMessage>;
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-sm font-medium text-primary hover:underline">
        {buttonLabel}
      </button>
    );
  }
  return (
    <form action={action} className="mt-2 space-y-3 rounded-2xl border bg-surface-muted/60 p-4">
      <p className="text-sm font-medium">{target.label}</p>
      <p className="text-xs text-muted">
        El registro original no se modifica: tu responsable revisará la solicitud y, si la aprueba, el cambio quedará en el historial.
      </p>
      <FormMessage>{state.message}</FormMessage>
      {target.sessionId ? <input type="hidden" name="sessionId" value={target.sessionId} /> : null}
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Fecha" name="date" type="date" max={maxDate} required defaultValue={v.date ?? target.date} error={fe.date} readOnly={Boolean(target.sessionId)} />
        <Field label="Entrada" name="start" type="time" required defaultValue={v.start ?? target.start} error={fe.start} />
        <Field label="Salida" name="end" type="time" required defaultValue={v.end ?? target.end} error={fe.end} />
      </div>
      <TextAreaField label="Motivo" name="reason" required minLength={5} maxLength={2000} rows={2} defaultValue={v.reason} error={fe.reason} />
      <div className="flex flex-wrap gap-2">
        <SubmitButton pendingLabel="Enviando…">Enviar solicitud</SubmitButton>
        <button type="button" onClick={() => setOpen(false)} className={buttonClass("ghost", "md")}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

function CancelButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="inline-flex items-center gap-1 text-xs font-medium text-danger hover:underline disabled:opacity-50">
      {pending ? <Loader2 className="size-3 animate-spin" aria-hidden /> : null}
      Cancelar solicitud
    </button>
  );
}

export function CancelCorrection({ id }: { id: string }) {
  const [state, action] = useActionState(cancelCorrection, idle);
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <CancelButton />
      {state.message && !state.ok ? <p className="text-xs text-danger">{state.message}</p> : null}
    </form>
  );
}
