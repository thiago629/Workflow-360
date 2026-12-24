"use client";

import { Plus } from "lucide-react";
import { useActionState, useState } from "react";
import { Field, FormMessage, SelectField, SubmitButton, TextAreaField } from "@/components/ui/form";
import { buttonClass } from "@/components/ui/primitives";
import type { FormState } from "@/lib/validation";
import { createTask } from "./actions";

export function TaskForm({
  defaultDate,
  people,
  startOpen = false,
}: {
  defaultDate?: string;
  /** Si se pasa, se puede asignar a otras personas (panel). */
  people?: { id: string; name: string }[];
  startOpen?: boolean;
}) {
  const [open, setOpen] = useState(startOpen);
  const [state, action] = useActionState<FormState, FormData>(createTask, {});
  const v = state.values ?? {};
  const fe = state.fieldErrors ?? {};

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={buttonClass("primary", "md", "w-full sm:w-auto")}>
        <Plus className="size-4" aria-hidden /> Nueva tarea
      </button>
    );
  }

  return (
    <form action={action} key={state.at ?? "form"} className="space-y-4">
      <FormMessage ok={state.ok}>{state.message}</FormMessage>
      <Field label="Título" name="title" required maxLength={200} defaultValue={v.title} error={fe.title} autoFocus />
      <TextAreaField label="Descripción (opcional)" name="description" maxLength={5000} defaultValue={v.description} error={fe.description} rows={3} />
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Fecha" name="date" type="date" defaultValue={v.date ?? defaultDate ?? ""} error={fe.date} hint="Vacío: sin fecha" />
        <Field label="Hora" name="time" type="time" defaultValue={v.time} error={fe.time} hint="Vacío: todo el día" />
        <SelectField label="Prioridad" name="priority" defaultValue={v.priority ?? "medium"} error={fe.priority}>
          <option value="low">Baja</option>
          <option value="medium">Media</option>
          <option value="high">Alta</option>
          <option value="urgent">Urgente</option>
        </SelectField>
      </div>
      {people ? (
        <SelectField label="Asignar a" name="assignee" defaultValue={v.assignee ?? ""} error={fe.assignee} required>
          <option value="" disabled>
            Elige una persona
          </option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </SelectField>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <SubmitButton pendingLabel="Guardando…">Crear tarea</SubmitButton>
        <button type="button" onClick={() => setOpen(false)} className={buttonClass("ghost", "md")}>
          Cerrar
        </button>
      </div>
    </form>
  );
}
