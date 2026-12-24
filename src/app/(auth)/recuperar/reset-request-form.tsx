"use client";

import { useActionState } from "react";
import { Field, FormMessage, SubmitButton } from "@/components/ui/form";
import { requestPasswordReset } from "@/features/auth/actions";

export function ResetRequestForm() {
  const [state, action] = useActionState(requestPasswordReset, {});
  return (
    <form action={action} className="mt-8 space-y-5" noValidate>
      <FormMessage ok={state.ok}>{state.message}</FormMessage>
      {state.ok ? null : (
        <>
          <Field
            label="Correo electrónico"
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            required
            defaultValue={state.values?.email}
            error={state.fieldErrors?.email}
          />
          <SubmitButton className="w-full" pendingLabel="Enviando…">
            Enviar enlace
          </SubmitButton>
        </>
      )}
    </form>
  );
}
