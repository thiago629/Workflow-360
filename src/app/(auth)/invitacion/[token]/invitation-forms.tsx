"use client";

import { useActionState } from "react";
import { Field, FormMessage, SubmitButton } from "@/components/ui/form";
import { acceptInvitationAsCurrentUser, acceptInvitationWithNewAccount } from "@/features/auth/actions";
import type { FormState } from "@/lib/validation";

export function NewAccountForm({ token }: { token: string }) {
  const [state, action] = useActionState(acceptInvitationWithNewAccount.bind(null, token), {});
  return (
    <form action={action} className="mt-6 space-y-5" noValidate>
      <FormMessage>{state.message}</FormMessage>
      <Field
        label="Nombre y apellidos"
        name="fullName"
        autoComplete="name"
        required
        defaultValue={state.values?.fullName}
        error={state.fieldErrors?.fullName}
      />
      <Field
        label="Contraseña"
        name="password"
        type="password"
        autoComplete="new-password"
        required
        hint="Mínimo 8 caracteres, con letras y números."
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
      <SubmitButton className="w-full" size="lg" pendingLabel="Creando tu cuenta…">
        Crear cuenta y unirme
      </SubmitButton>
      <p className="text-xs leading-relaxed text-muted">
        Tu empresa tratará tus datos para gestionar tu jornada y tu actividad laboral. La ubicación solo se registra
        cuando tú la añades.
      </p>
    </form>
  );
}

export function AcceptAsCurrentUser({ token, companyName }: { token: string; companyName: string }) {
  const [state, action] = useActionState<FormState>(() => acceptInvitationAsCurrentUser(token), {});
  return (
    <form action={action} className="mt-6 space-y-4">
      <FormMessage>{state.message}</FormMessage>
      <SubmitButton className="w-full" size="lg" pendingLabel="Uniéndote…">
        Unirme a {companyName}
      </SubmitButton>
    </form>
  );
}
