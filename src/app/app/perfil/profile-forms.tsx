"use client";

import { useActionState, useEffect, useRef } from "react";
import { Field, FormMessage, SubmitButton } from "@/components/ui/form";
import { changePassword, updateProfile } from "@/features/auth/actions";

export function ProfileForm({ fullName, email }: { fullName: string; email: string }) {
  const [state, action] = useActionState(updateProfile, {});
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormMessage ok={state.ok}>{state.message}</FormMessage>
      <Field label="Nombre y apellidos" name="fullName" defaultValue={state.values?.fullName ?? fullName} autoComplete="name" error={state.fieldErrors?.fullName} />
      <Field label="Correo electrónico" value={email} readOnly disabled hint="Para cambiarlo, contacta con tu empresa." />
      <SubmitButton variant="secondary" pendingLabel="Guardando…">
        Guardar cambios
      </SubmitButton>
    </form>
  );
}

export function ChangePasswordForm() {
  const [state, action] = useActionState(changePassword, {});
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state]);
  return (
    <form ref={formRef} action={action} className="space-y-4" noValidate>
      <FormMessage ok={state.ok}>{state.message}</FormMessage>
      <Field label="Contraseña actual" name="current" type="password" autoComplete="current-password" error={state.fieldErrors?.current} />
      <Field
        label="Nueva contraseña"
        name="password"
        type="password"
        autoComplete="new-password"
        hint="Mínimo 8 caracteres, con letras y números."
        error={state.fieldErrors?.password}
      />
      <Field label="Repite la nueva contraseña" name="confirm" type="password" autoComplete="new-password" error={state.fieldErrors?.confirm} />
      <SubmitButton variant="secondary" pendingLabel="Actualizando…">
        Cambiar contraseña
      </SubmitButton>
    </form>
  );
}
