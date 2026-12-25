"use server";

import { z } from "zod";
import { failure, success, type ActionResult } from "@/lib/action-result";
import { getSessionContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

const subscriptionSchema = z.object({
  endpoint: z.url().startsWith("https://").max(1000),
  keys: z.object({ p256dh: z.string().min(20).max(200), auth: z.string().min(8).max(100) }),
});

/** Guarda la suscripción push de ESTE dispositivo para el usuario actual. */
export async function savePushSubscription(json: unknown, userAgent: string): Promise<ActionResult> {
  const ctx = await getSessionContext();
  if (!ctx) return failure("Tu sesión ha caducado.");
  const parsed = subscriptionSchema.safeParse(json);
  if (!parsed.success) return failure("Suscripción no válida.");
  const supabase = await createClient();
  // Si el mismo dispositivo estaba asociado a otra cuenta, la fila es de otro usuario y RLS no la deja tocar:
  // se intenta borrar la propia (si existía) y se inserta de nuevo.
  await supabase.from("push_subscriptions").delete().eq("endpoint", parsed.data.endpoint);
  const { error } = await supabase.from("push_subscriptions").insert({
    user_id: ctx.userId,
    endpoint: parsed.data.endpoint,
    p256dh: parsed.data.keys.p256dh,
    auth_key: parsed.data.keys.auth,
    user_agent: userAgent.slice(0, 300) || null,
  });
  if (error) {
    if (error.code === "23505") return failure("Este dispositivo ya recibe avisos de otra cuenta. Desactívalos allí primero.");
    return failure("No se pudieron activar las notificaciones.");
  }
  return success("Notificaciones activadas en este dispositivo.");
}

export async function removePushSubscription(endpoint: string): Promise<ActionResult> {
  const ctx = await getSessionContext();
  if (!ctx) return failure("Tu sesión ha caducado.");
  const supabase = await createClient();
  const { error } = await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint);
  if (error) return failure("No se pudieron desactivar.");
  return success("Notificaciones desactivadas en este dispositivo.");
}
