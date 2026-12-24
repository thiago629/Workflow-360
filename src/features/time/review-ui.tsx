"use client";

import { Check, Loader2, X } from "lucide-react";
import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { FormMessage } from "@/components/ui/form";
import { buttonClass } from "@/components/ui/primitives";
import { idle } from "@/lib/action-result";
import { reviewCorrection } from "./review-actions";

function DecisionButton({ decision }: { decision: "approve" | "reject" }) {
  const { pending, data } = useFormStatus();
  const mine = pending && data?.get("decision") === decision;
  return (
    <button
      type="submit"
      name="decision"
      value={decision}
      disabled={pending}
      className={buttonClass(decision === "approve" ? "primary" : "secondary", "sm", decision === "reject" ? "text-danger" : "")}
    >
      {mine ? <Loader2 className="size-4 animate-spin" aria-hidden /> : decision === "approve" ? <Check className="size-4" aria-hidden /> : <X className="size-4" aria-hidden />}
      {decision === "approve" ? "Aprobar" : "Rechazar"}
    </button>
  );
}

export function ReviewForm({ id, selfRequest }: { id: string; selfRequest: boolean }) {
  const [state, action] = useActionState(reviewCorrection, idle);
  const [comment, setComment] = useState("");
  if (state.ok) return <FormMessage ok>{state.message}</FormMessage>;
  if (selfRequest) return <p className="text-xs text-muted">Es tu propia solicitud: la revisa otra persona.</p>;
  return (
    <form action={action} className="space-y-2">
      <label className="sr-only" htmlFor={`comment-${id}`}>
        Comentario
      </label>
      <input
        id={`comment-${id}`}
        name="comment"
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        maxLength={2000}
        placeholder="Comentario (obligatorio para rechazar)"
        className="h-9 w-full rounded-[var(--radius-control)] border bg-surface px-3 text-sm focus:border-primary focus:outline-none focus:ring-4 focus:ring-ring"
      />
      <input type="hidden" name="id" value={id} />
      <div className="flex flex-wrap gap-2">
        <DecisionButton decision="approve" />
        <DecisionButton decision="reject" />
      </div>
      {state.message ? <FormMessage>{state.message}</FormMessage> : null}
    </form>
  );
}
