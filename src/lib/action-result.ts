/** Resultado de una acción de servidor que no necesita campos de formulario. */
export type ActionResult = { ok: boolean; message: string | null; at: number };

export const idle: ActionResult = { ok: false, message: null, at: 0 };

export function success(message: string | null = null): ActionResult {
  return { ok: true, message, at: Date.now() };
}

export function failure(message: string): ActionResult {
  return { ok: false, message, at: Date.now() };
}

type PgError = { code?: string; message?: string } | null | undefined;

/**
 * Traduce errores de la base de datos a un mensaje para la persona usuaria.
 * Solo se muestran tal cual los mensajes que escribimos nosotros (en español).
 */
export function dbErrorMessage(error: PgError, fallback = "No se pudo completar la acción. Inténtalo de nuevo."): string {
  if (!error) return fallback;
  const msg = error.message ?? "";
  if (/permission denied|row-level security/i.test(msg)) return "No tienes permiso para esta acción.";
  if (error.code === "23505") return "Ese registro ya existe.";
  if (error.code === "23503") return "No se puede completar: hay datos relacionados.";
  if (["P0001", "42501", "22023"].includes(error.code ?? "") && /[áéíóúñ¿¡]|^[A-ZÁÉÍÓÚ][a-záéíóúñ ]+/.test(msg)) return msg;
  return fallback;
}

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
