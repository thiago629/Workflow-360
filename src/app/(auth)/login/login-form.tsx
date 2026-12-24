"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Field, FormMessage, SubmitButton } from "@/components/ui/form";
import { signIn } from "@/features/auth/actions";

export function LoginForm({ next }: { next: string }) {
  const [state, action] = useActionState(signIn, {});
  return (
    <form action={action} className="mt-8 space-y-5" noValidate>
      <input type="hidden" name="next" value={next} />
      <FormMessage>{state.message}</FormMessage>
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
      <div className="space-y-2">
        <Field
          label="Contraseña"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          error={state.fieldErrors?.password}
        />
        <div className="text-right">
          <Link href="/recuperar" className="text-sm font-medium text-primary hover:underline">
            ¿Has olvidado tu contraseña?
          </Link>
        </div>
      </div>
      <SubmitButton className="w-full" pendingLabel="Accediendo…">
        Entrar
      </SubmitButton>
      <p className="text-center text-xs leading-relaxed text-muted">
        ¿No tienes cuenta? Las cuentas se crean por invitación de tu empresa.
      </p>
    </form>
  );
}
