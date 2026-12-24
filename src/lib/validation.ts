import { z } from "zod";

/** Reglas compartidas cliente/servidor. Deben coincidir con supabase/config.jsonc (auth). */
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: "Introduce un correo electrónico válido" }));

export const passwordSchema = z
  .string()
  .min(8, { error: "La contraseña debe tener al menos 8 caracteres" })
  .max(72, { error: "La contraseña no puede superar 72 caracteres" })
  .regex(/[A-Za-z]/, { error: "Incluye al menos una letra" })
  .regex(/\d/, { error: "Incluye al menos un número" });

export const fullNameSchema = z
  .string()
  .trim()
  .min(2, { error: "Escribe tu nombre y apellidos" })
  .max(160, { error: "El nombre es demasiado largo" });

/** Estado devuelto por las Server Actions de formulario. */
export type FormState = {
  ok?: boolean;
  message?: string;
  fieldErrors?: Record<string, string>;
  /** Valores NO sensibles para repoblar el formulario tras un error (nunca contraseñas). */
  values?: Record<string, string>;
  /** Marca de tiempo del envío correcto (sirve para reiniciar el formulario). */
  at?: number;
};

export function fieldErrorsFrom(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    out[key] ??= issue.message;
  }
  return out;
}

/** Solo rutas internas para redirecciones tras login (evita open redirects). */
export function safeNextPath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return null;
  return value;
}
