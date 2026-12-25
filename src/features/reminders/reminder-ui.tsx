"use client";

import { BellOff, BellRing, Loader2, Plus, Trash2 } from "lucide-react";
import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { Field, FormMessage, SelectField, SubmitButton, TextAreaField } from "@/components/ui/form";
import { Badge, buttonClass } from "@/components/ui/primitives";
import { idle } from "@/lib/action-result";
import type { FormState } from "@/lib/validation";
import { cn } from "@/lib/utils";
import { createReminder, deleteReminder, toggleReminder } from "./actions";

export function ReminderForm({ today }: { today: string }) {
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState<FormState, FormData>(createReminder, {});
  const v = state.values ?? {};
  const fe = state.fieldErrors ?? {};

  if (!open) {
    return (
      <div className="space-y-3">
        {state.ok ? <FormMessage ok>{state.message}</FormMessage> : null}
        <button type="button" onClick={() => setOpen(true)} className={buttonClass("primary", "md", "w-full sm:w-auto")}>
          <Plus className="size-4" aria-hidden /> Nuevo recordatorio
        </button>
      </div>
    );
  }
  return (
    <form action={action} key={state.at ?? "form"} className="space-y-4">
      <FormMessage ok={state.ok}>{state.message}</FormMessage>
      <Field label="¿Qué quieres recordar?" name="title" required maxLength={200} defaultValue={v.title} error={fe.title} autoFocus />
      <TextAreaField label="Notas (opcional)" name="notes" maxLength={2000} rows={2} defaultValue={v.notes} error={fe.notes} />
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Fecha" name="date" type="date" required min={today} defaultValue={v.date ?? today} error={fe.date} />
        <Field label="Hora" name="time" type="time" required defaultValue={v.time} error={fe.time} />
        <SelectField label="Repetir" name="recurrence" defaultValue={v.recurrence ?? "none"} error={fe.recurrence}>
          <option value="none">No repetir</option>
          <option value="daily">Cada día</option>
          <option value="weekly">Cada semana</option>
          <option value="monthly">Cada mes</option>
        </SelectField>
      </div>
      <div className="flex flex-wrap gap-2">
        <SubmitButton pendingLabel="Guardando…">Crear recordatorio</SubmitButton>
        <button type="button" onClick={() => setOpen(false)} className={buttonClass("ghost", "md")}>
          Cerrar
        </button>
      </div>
    </form>
  );
}

function SmallSubmit({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      aria-label={label}
      title={label}
      className={cn("grid size-9 place-items-center rounded-xl border text-muted hover:bg-surface-muted hover:text-foreground disabled:opacity-50", className)}
    >
      {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : children}
    </button>
  );
}

export function ReminderItem({
  reminder,
}: {
  reminder: { id: string; title: string; notes: string | null; enabled: boolean; when: string | null; recurrence: string; lastSent: string | null };
}) {
  const [toggleState, toggleAction] = useActionState(toggleReminder, idle);
  const [deleteState, deleteAction] = useActionState(deleteReminder, idle);
  const [confirm, setConfirm] = useState(false);
  const error = [toggleState, deleteState].find((s) => s.message && !s.ok)?.message;
  return (
    <li className="py-3">
      <div className="flex items-start gap-3">
        <span className={cn("mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl", reminder.enabled ? "bg-primary-soft text-primary" : "bg-surface-muted text-muted")}>
          {reminder.enabled ? <BellRing className="size-4" aria-hidden /> : <BellOff className="size-4" aria-hidden />}
        </span>
        <div className="min-w-0 flex-1">
          <p className={cn("font-medium [overflow-wrap:anywhere]", !reminder.enabled && "text-muted")}>{reminder.title}</p>
          {reminder.notes ? <p className="text-sm text-muted [overflow-wrap:anywhere]">{reminder.notes}</p> : null}
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
            <Badge>{reminder.recurrence}</Badge>
            {reminder.enabled && reminder.when ? <span>Próximo aviso: {reminder.when}</span> : null}
            {!reminder.enabled ? <span>Desactivado</span> : null}
            {reminder.enabled && !reminder.when ? <span>Ya avisado{reminder.lastSent ? ` (${reminder.lastSent})` : ""}</span> : null}
          </div>
        </div>
        <div className="flex gap-1.5">
          {reminder.when || !reminder.enabled ? (
            <form action={toggleAction}>
              <input type="hidden" name="id" value={reminder.id} />
              <input type="hidden" name="enabled" value={reminder.enabled ? "false" : "true"} />
              <SmallSubmit label={reminder.enabled ? "Desactivar recordatorio" : "Activar recordatorio"}>
                {reminder.enabled ? <BellOff className="size-4" aria-hidden /> : <BellRing className="size-4" aria-hidden />}
              </SmallSubmit>
            </form>
          ) : null}
          {confirm ? (
            <form action={deleteAction} className="flex gap-1.5">
              <input type="hidden" name="id" value={reminder.id} />
              <SmallSubmit label="Confirmar: eliminar recordatorio" className="border-danger/40 text-danger">
                <Trash2 className="size-4" aria-hidden />
              </SmallSubmit>
              <button type="button" onClick={() => setConfirm(false)} className="px-2 text-xs font-medium text-muted hover:text-foreground">
                No
              </button>
            </form>
          ) : (
            <button
              type="button"
              aria-label="Eliminar recordatorio"
              title="Eliminar recordatorio"
              onClick={() => setConfirm(true)}
              className="grid size-9 place-items-center rounded-xl border text-muted hover:bg-surface-muted hover:text-danger"
            >
              <Trash2 className="size-4" aria-hidden />
            </button>
          )}
        </div>
      </div>
      {error ? <p role="alert" className="mt-2 text-xs font-medium text-danger">{error}</p> : null}
    </li>
  );
}
