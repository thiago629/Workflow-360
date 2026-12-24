import type { Metadata } from "next";
import { NewPasswordForm } from "./new-password-form";

export const metadata: Metadata = { title: "Nueva contraseña" };

/** Se llega aquí desde el enlace de recuperación (/auth/confirm crea la sesión). */
export default function ResetPasswordPage() {
  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight">Crea una contraseña nueva</h1>
      <p className="mt-1.5 text-sm text-muted">Mínimo 8 caracteres, con letras y números.</p>
      <NewPasswordForm />
    </>
  );
}
