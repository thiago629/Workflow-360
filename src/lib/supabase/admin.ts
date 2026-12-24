import "server-only";
import { createClient } from "@supabase/supabase-js";
import { requirePublicEnv } from "@/lib/env";

/**
 * Cliente con la clave secreta: ignora RLS. Uso EXCLUSIVO en servidor y solo para
 * operaciones que Auth no permite hacer con la sesión del usuario (crear la cuenta
 * de una persona invitada). Nunca devolver sus resultados sin filtrar al cliente.
 */
export function createAdminClient() {
  const env = requirePublicEnv();
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!secret) {
    throw new Error("Falta SUPABASE_SECRET_KEY en el servidor.");
  }
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, secret, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
