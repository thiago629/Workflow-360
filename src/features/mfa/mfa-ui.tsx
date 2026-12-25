"use client";

import { ShieldCheck } from "lucide-react";
import { useActionState } from "react";
import { Field, FormMessage, SubmitButton } from "@/components/ui/form";
import { idle } from "@/lib/action-result";
import type { FormState } from "@/lib/validation";
import { confirmTotpEnroll, removeFactor, startTotpEnroll, verifyMfa, type EnrollState } from "./actions";

function CodeField({ error }: { error?: string }) {
  return (
    <Field
      label="Código de 6 cifras"
      name="code"
      inputMode="numeric"
      autoComplete="one-time-code"
      pattern="[0-9 ]{6,7}"
      maxLength={7}
      required
      autoFocus
      error={error}
      className="max-w-48"
    />
  );
}

export function EnrollTotp() {
  const [start, startAction] = useActionState<EnrollState, FormData>(startTotpEnroll, {});
  const [confirm, confirmAction] = useActionState<EnrollState, FormData>(confirmTotpEnroll, {});

  if (confirm.message && confirm.at) return <FormMessage ok>{confirm.message}</FormMessage>;

  const pending = confirm.factorId ? confirm : start;
  if (!pending.factorId) {
    return (
      <form action={startAction} className="space-y-3">
        <FormMessage>{start.message}</FormMessage>
        <p className="text-sm text-muted">
          Necesitas una app de autenticación en el móvil (por ejemplo Google Authenticator, Microsoft Authenticator o la de tu gestor de
          contraseñas).
        </p>
        <SubmitButton pendingLabel="Preparando…">
          <ShieldCheck className="size-4" aria-hidden /> Activar doble factor
        </SubmitButton>
      </form>
    );
  }
  return (
    <form action={confirmAction} className="space-y-4">
      <input type="hidden" name="factorId" value={pending.factorId} />
      <ol className="list-decimal space-y-3 pl-5 text-sm">
        <li>
          Abre tu app de autenticación y escanea este código:
          {/* eslint-disable-next-line @next/next/no-img-element -- SVG en data URL generado por Supabase */}
          <img src={pending.qr} alt="Código QR para la app de autenticación" className="mt-2 size-44 rounded-xl bg-white p-2" />
        </li>
        <li>
          ¿No puedes escanearlo? Escribe esta clave en la app:{" "}
          <code className="break-all rounded bg-surface-muted px-1.5 py-0.5 text-xs">{pending.secret}</code>
        </li>
        <li>Escribe el código de 6 cifras que muestra la app.</li>
      </ol>
      <CodeField error={confirm.fieldErrors?.code} />
      <SubmitButton pendingLabel="Comprobando…">Confirmar</SubmitButton>
    </form>
  );
}

export function VerifyForm({ next }: { next: string }) {
  const [state, action] = useActionState<FormState, FormData>(verifyMfa, {});
  return (
    <form action={action} className="space-y-4">
      <FormMessage>{state.message}</FormMessage>
      <input type="hidden" name="next" value={next} />
      <CodeField error={state.fieldErrors?.code} />
      <SubmitButton pendingLabel="Comprobando…" className="w-full">
        Verificar
      </SubmitButton>
    </form>
  );
}

export function RemoveFactorButton({ factorId }: { factorId: string }) {
  const [state, action] = useActionState(removeFactor, idle);
  return (
    <form action={action} className="flex flex-col items-end gap-1">
      <input type="hidden" name="factorId" value={factorId} />
      <SubmitButton variant="ghost" size="sm" className="text-danger" pendingLabel="Desactivando…">
        Desactivar
      </SubmitButton>
      {state.message ? <p className={`text-xs ${state.ok ? "text-success" : "text-danger"}`}>{state.message}</p> : null}
    </form>
  );
}
