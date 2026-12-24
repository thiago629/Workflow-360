"use client";

import { Check, CircleDot, Clock, Loader2, MapPin, RotateCcw, Trash2, X } from "lucide-react";
import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { Badge } from "@/components/ui/primitives";
import { idle } from "@/lib/action-result";
import { cn } from "@/lib/utils";
import { deleteTask, setTaskStatus } from "./actions";

type Priority = "low" | "medium" | "high" | "urgent";
type Status = "pending" | "in_progress" | "done" | "cancelled";

export type TaskItemData = {
  id: string;
  title: string;
  description: string | null;
  priority: Priority;
  status: Status;
  whenLabel: string | null;
  overdue: boolean;
  location: string | null;
  assigneeName?: string | null;
  canDelete: boolean;
  assignedByOther: boolean;
};

const PRIORITY: Record<Priority, { label: string; tone: "neutral" | "primary" | "warning" | "danger" }> = {
  low: { label: "Baja", tone: "neutral" },
  medium: { label: "Media", tone: "primary" },
  high: { label: "Alta", tone: "warning" },
  urgent: { label: "Urgente", tone: "danger" },
};

function IconSubmit({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      aria-label={label}
      title={label}
      className={cn(
        "grid size-9 shrink-0 place-items-center rounded-xl border text-muted transition-colors hover:bg-surface-muted hover:text-foreground disabled:opacity-50",
        className,
      )}
    >
      {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : children}
    </button>
  );
}

export function TaskItem({ task }: { task: TaskItemData }) {
  const [statusState, statusAction] = useActionState(setTaskStatus, idle);
  const [deleteState, deleteAction] = useActionState(deleteTask, idle);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const done = task.status === "done";
  const cancelled = task.status === "cancelled";
  const error = [statusState, deleteState].find((s) => s.message && !s.ok)?.message;

  const next: { status: Status; label: string; icon: React.ReactNode } =
    task.status === "pending"
      ? { status: "in_progress", label: "Empezar tarea", icon: <CircleDot className="size-4" aria-hidden /> }
      : task.status === "in_progress"
        ? { status: "done", label: "Marcar como hecha", icon: <Check className="size-4" aria-hidden /> }
        : { status: "pending", label: "Reabrir tarea", icon: <RotateCcw className="size-4" aria-hidden /> };

  return (
    <li className="py-3">
      <div className="flex items-start gap-3">
        <form action={statusAction}>
          <input type="hidden" name="id" value={task.id} />
          <input type="hidden" name="status" value={next.status} />
          <IconSubmit
            label={next.label}
            className={cn(
              task.status === "in_progress" && "border-primary/40 text-primary",
              done && "border-success/40 bg-success-soft text-success",
            )}
          >
            {next.icon}
          </IconSubmit>
        </form>

        <div className="min-w-0 flex-1">
          <p className={cn("font-medium [overflow-wrap:anywhere]", (done || cancelled) && "text-muted line-through")}>{task.title}</p>
          {task.description ? <p className="mt-0.5 text-sm text-muted [overflow-wrap:anywhere]">{task.description}</p> : null}
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
            <Badge tone={PRIORITY[task.priority].tone}>{PRIORITY[task.priority].label}</Badge>
            {task.status === "in_progress" ? <Badge tone="primary">En curso</Badge> : null}
            {cancelled ? <Badge>Cancelada</Badge> : null}
            {task.whenLabel ? (
              <span className={cn("inline-flex items-center gap-1", task.overdue && !done && "font-medium text-danger")}>
                <Clock className="size-3.5" aria-hidden /> {task.overdue && !done ? "Vencida · " : ""}
                {task.whenLabel}
              </span>
            ) : null}
            {task.location ? (
              <span className="inline-flex items-center gap-1">
                <MapPin className="size-3.5" aria-hidden /> {task.location}
              </span>
            ) : null}
            {task.assigneeName ? <span>· {task.assigneeName}</span> : null}
            {task.assignedByOther ? <span>· Asignada por tu empresa</span> : null}
          </div>
        </div>

        <div className="flex gap-1.5">
          {!cancelled && !done ? (
            <form action={statusAction}>
              <input type="hidden" name="id" value={task.id} />
              <input type="hidden" name="status" value="cancelled" />
              <IconSubmit label="Cancelar tarea">
                <X className="size-4" aria-hidden />
              </IconSubmit>
            </form>
          ) : null}
          {task.canDelete ? (
            confirmDelete ? (
              <form action={deleteAction} className="flex gap-1.5">
                <input type="hidden" name="id" value={task.id} />
                <IconSubmit label="Confirmar: eliminar tarea" className="border-danger/40 text-danger">
                  <Trash2 className="size-4" aria-hidden />
                </IconSubmit>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="h-9 rounded-xl px-2 text-xs font-medium text-muted hover:text-foreground"
                >
                  No
                </button>
              </form>
            ) : (
              <button
                type="button"
                aria-label="Eliminar tarea"
                title="Eliminar tarea"
                onClick={() => setConfirmDelete(true)}
                className="grid size-9 place-items-center rounded-xl border text-muted hover:bg-surface-muted hover:text-danger"
              >
                <Trash2 className="size-4" aria-hidden />
              </button>
            )
          ) : null}
        </div>
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-xs font-medium text-danger">
          {error}
        </p>
      ) : null}
    </li>
  );
}
