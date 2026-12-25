import "server-only";
import webpush from "web-push";
import { createAdminClient } from "@/lib/supabase/admin";

export function isPushConfigured() {
  return Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

type Claimed = { notification_id: string; user_id: string; title: string; body: string | null; link: string | null };

/**
 * Reclama los avisos pendientes (cada uno una sola vez) y los envía a los dispositivos suscritos.
 * Las suscripciones caducadas (404/410) se eliminan.
 */
export async function dispatchPendingPush() {
  if (!isPushConfigured()) return { claimed: 0, sent: 0, failed: 0, removed: 0, skipped: "VAPID no configurado" };
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || "mailto:no-reply@workflow360.local",
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
    process.env.VAPID_PRIVATE_KEY!,
  );
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("claim_push_batch", { p_limit: 200 });
  if (error) throw new Error("No se pudo leer la cola de avisos");
  const batch = (data ?? []) as Claimed[];
  if (batch.length === 0) return { claimed: 0, sent: 0, failed: 0, removed: 0 };

  const userIds = [...new Set(batch.map((b) => b.user_id))];
  const { data: subs } = await admin.from("push_subscriptions").select("id, user_id, endpoint, p256dh, auth_key").in("user_id", userIds);
  let sent = 0;
  let failed = 0;
  const dead: string[] = [];
  await Promise.all(
    batch.flatMap((n) =>
      (subs ?? [])
        .filter((s) => s.user_id === n.user_id)
        .map(async (s) => {
          try {
            await webpush.sendNotification(
              { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth_key } },
              JSON.stringify({ id: n.notification_id, title: n.title, body: n.body ?? "", link: n.link ?? "/app/alertas" }),
              { TTL: 3600, urgency: "normal" },
            );
            sent++;
          } catch (e) {
            const status = (e as { statusCode?: number }).statusCode;
            if (status === 404 || status === 410) dead.push(s.id);
            else failed++;
          }
        }),
    ),
  );
  if (dead.length) await admin.from("push_subscriptions").delete().in("id", dead);
  return { claimed: batch.length, sent, failed, removed: dead.length };
}
