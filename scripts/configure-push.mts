/**
 * Guarda en Supabase Vault la URL de /api/cron/push y CRON_SECRET para que pg_cron
 * dispare el envío de notificaciones push cada minuto.
 * Uso local:  node --env-file=.env.local scripts/configure-push.mts
 * (En local la base de datos está en Docker: llega a tu PC por host.docker.internal.)
 * En producción: PUSH_DISPATCH_URL=https://tu-dominio/api/cron/push con las variables de producción.
 */
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secretKey = process.env.SUPABASE_SECRET_KEY;
const cronSecret = process.env.CRON_SECRET;
const target = process.env.PUSH_DISPATCH_URL ?? "http://host.docker.internal:3000/api/cron/push";
if (!url || !secretKey || !cronSecret) {
  console.error("Faltan NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY o CRON_SECRET.");
  process.exit(1);
}
const admin = createClient(url, secretKey, { auth: { persistSession: false } });
const { error } = await admin.rpc("configure_push_dispatch", { p_url: target, p_secret: cronSecret });
if (error) {
  console.error("No se pudo configurar:", error.message);
  process.exit(1);
}
console.log(`Envío push configurado → ${target}`);
