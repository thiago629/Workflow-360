"use client";

import { useActionState } from "react";
import { Field, FormMessage, SubmitButton } from "@/components/ui/form";
import { setNewPassword } from "@/features/auth/actions";

export function NewPasswordForm() {
  const [state, action] = useActionState(setNewPassword, {});
  return (
    <form action={action} className="mt-8 space-y-5" noValidate>
      <FormMessage>{state.message}</FormMessage>
      <Field
        label="Nueva contraseña"
        name="password"
        type="password"
        autoComplete="new-password"
        required
        error={state.fieldErrors?.password}
      />
      <Field
        label="Repite la contraseña"
        name="confirm"
        type="password"
        autoComplete="new-password"
        required
        error={state.fieldErrors?.confirm}
      />
      <SubmitButton className="w-full" pendingLabel="Guardando…">
        Guardar y entrar
      </SubmitButton>
    </form>
  );
}
