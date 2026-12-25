"use client";

import { Copy, Download, KeyRound, ShieldCheck } from "lucide-react";
import { useActionState, useState, useTransition } from "react";
import { Field, FormMessage, SubmitButton } from "@/components/ui/form";
import { idle } from "@/lib/action-result";
import type { FormState } from "@/lib/validation";
import {
  confirmTotpEnroll,
  generateRecoveryCodes,
  redeemRecoveryCode,
  removeFactor,
  resetEmployeeMfa,
  startTotpEnroll,
  verifyMfa,
  type EnrollState,
  type RecoveryCodesState,
} from "./actions";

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
  const [recovery, recoveryAction] = useActionState<FormState, FormData>(redeemRecoveryCode, {});
  const [useRecovery, setUseRecovery] = useState(false);

  if (useRecovery) {
    return (
      <form action={recoveryAction} className="space-y-4">
        <FormMessage>{recovery.message}</FormMessage>
        <p className="text-sm text-muted">
          Escribe uno de los códigos de recuperación que guardaste. Se quitará el doble factor y tendrás que volver a activarlo con tu
          móvil nuevo.
        </p>
        <Field
          label="Código de recuperación"
          name="recoveryCode"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="1a2b-3c4d-5e6f-7a8b"
          required
          autoFocus
          error={recovery.fieldErrors?.recoveryCode}
        />
        <SubmitButton pendingLabel="Comprobando…" className="w-full">
          Usar código
        </SubmitButton>
        <button type="button" onClick={() => setUseRecovery(false)} className="w-full text-sm font-medium text-primary hover:underline">
          Volver al código de la app
        </button>
      </form>
    );
  }
  return (
    <form action={action} className="space-y-4">
      <FormMessage>{state.message}</FormMessage>
      <input type="hidden" name="next" value={next} />
      <CodeField error={state.fieldErrors?.code} />
      <SubmitButton pendingLabel="Comprobando…" className="w-full">
        Verificar
      </SubmitButton>
      <button type="button" onClick={() => setUseRecovery(true)} className="w-full text-sm font-medium text-primary hover:underline">
        ¿No tienes el móvil? Usa un código de recuperación
      </button>
    </form>
  );
}

/** El doble factor de esta cuenta se ha restablecido: basta con continuar (renueva la sesión). */
export function ContinueWithoutMfa({ next }: { next: string }) {
  const [state, action] = useActionState<FormState, FormData>(verifyMfa, {});
  return (
    <form action={action} className="space-y-4">
      <FormMessage>{state.message}</FormMessage>
      <input type="hidden" name="next" value={next} />
      <p className="text-sm">Tu doble factor se ha restablecido. Puedes entrar y volver a activarlo desde tu perfil.</p>
      <SubmitButton pendingLabel="Entrando…" className="w-full">
        Continuar
      </SubmitButton>
    </form>
  );
}

export function RecoveryCodes({ remaining, generated }: { remaining: number; generated: boolean }) {
  const [state, setState] = useState<RecoveryCodesState>({});
  const [pending, startTransition] = useTransition();
  const [copied, setCopied] = useState(false);
  const text = state.codes ? `WORKFLOW 360 · códigos de recuperación\n\n${state.codes.join("\n")}\n\nCada código sirve una sola vez.\n` : "";

  const generate = () =>
    startTransition(async () => {
      setCopied(false);
      setState(await generateRecoveryCodes());
    });

  if (state.codes) {
    return (
      <div className="space-y-4">
        <div role="status" className="rounded-xl bg-warning-soft p-3 text-sm text-warning">
          Guárdalos ahora en un sitio seguro (gestor de contraseñas o papel). No se volverán a mostrar.
        </div>
        <ol className="grid grid-cols-2 gap-2 font-mono text-sm">
          {state.codes.map((c) => (
            <li key={c} className="rounded-lg bg-surface-muted px-3 py-2 text-center tracking-wide">
              {c}
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={async () => {
              await navigator.clipboard.writeText(text);
              setCopied(true);
            }}
            className="inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium hover:bg-surface-muted"
          >
            <Copy className="size-4" aria-hidden /> {copied ? "Copiados" : "Copiar"}
          </button>
          <a
            href={`data:text/plain;charset=utf-8,${encodeURIComponent(text)}`}
            download="workflow360-codigos-recuperacion.txt"
            className="inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium hover:bg-surface-muted"
          >
            <Download className="size-4" aria-hidden /> Descargar .txt
          </a>
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">
        {generated
          ? `Te quedan ${remaining} de 10 códigos sin usar. Generar códigos nuevos anula los anteriores.`
          : "Sirven para entrar si pierdes el móvil. Cada uno se puede usar una sola vez."}
      </p>
      {state.message ? <p className="text-sm text-danger">{state.message}</p> : null}
      <button
        type="button"
        onClick={generate}
        disabled={pending}
        className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary/90 disabled:opacity-60"
      >
        <KeyRound className="size-4" aria-hidden /> {pending ? "Generando…" : generated ? "Generar códigos nuevos" : "Generar códigos"}
      </button>
    </div>
  );
}

export function ResetMfaButton({ employeeId, name }: { employeeId: string; name: string }) {
  const [state, action] = useActionState(resetEmployeeMfa, idle);
  const [confirming, setConfirming] = useState(false);
  if (state.ok) return <FormMessage ok>{state.message}</FormMessage>;
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="employeeId" value={employeeId} />
      {state.message ? <FormMessage>{state.message}</FormMessage> : null}
      {confirming ? (
        <div className="space-y-3 rounded-xl border border-danger/40 p-3 text-sm">
          <p>
            ¿Restablecer el doble factor de <strong>{name}</strong>? Haz esto solo si has comprobado que es esa persona (por ejemplo, en
            persona o por teléfono). Quedará registrado.
          </p>
          <div className="flex gap-2">
            <SubmitButton variant="danger" size="sm" pendingLabel="Restableciendo…">
              Sí, restablecer
            </SubmitButton>
            <button type="button" onClick={() => setConfirming(false)} className="rounded-xl px-3 py-1.5 text-sm font-medium hover:bg-surface-muted">
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="rounded-xl border px-3 py-2 text-sm font-medium text-danger hover:bg-surface-muted"
        >
          Restablecer doble factor
        </button>
      )}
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
