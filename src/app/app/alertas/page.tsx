import type { Metadata } from "next";
import { Suspense } from "react";
import { Card, CardHeader } from "@/components/ui/primitives";
import { MarkAllRead, NotificationItem } from "@/features/notifications/notification-ui";
import { getNotifications } from "@/features/notifications/queries";
import { getMyReminders, RECURRENCE_LABEL } from "@/features/reminders/queries";
import { ReminderForm, ReminderItem } from "@/features/reminders/reminder-ui";
import { requireWorkerArea } from "@/lib/auth/guards";
import { currentTimeMs, dateKey, formatWhen } from "@/lib/time";

export const metadata: Metadata = { title: "Alertas" };

export default function AlertasPage() {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Alertas</h1>
        <p className="text-sm text-muted">Tus recordatorios y los avisos de tu empresa.</p>
      </div>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-surface-muted" aria-busy="true" />}>
        <Alertas />
      </Suspense>
    </div>
  );
}

async function Alertas() {
  const ctx = await requireWorkerArea();
  const tz = ctx.active.timezone;
  const today = dateKey(new Date(currentTimeMs()), tz);
  const [reminders, notifications] = await Promise.all([getMyReminders(ctx.userId), getNotifications(ctx.userId)]);
  const unread = notifications.filter((n) => !n.read_at).length;

  return (
    <>
      <Card>
        <CardHeader
          title="Avisos"
          description={notifications.length === 0 ? "No tienes avisos todavía." : unread ? `${unread} sin leer` : "Todo leído."}
          action={unread > 0 ? <MarkAllRead /> : undefined}
        />
        {notifications.length > 0 ? (
          <ul className="divide-y">
            {notifications.map((n) => (
              <NotificationItem
                key={n.id}
                n={{ id: n.id, type: n.type, title: n.title, body: n.body, link: n.link, read: Boolean(n.read_at), when: formatWhen(n.created_at, today, tz) }}
              />
            ))}
          </ul>
        ) : null}
      </Card>

      <Card>
        <CardHeader
          title="Recordatorios"
          description="Aparecerán como aviso aquí a la hora indicada (en este dispositivo también, si activas las notificaciones en tu perfil)."
        />
        <ReminderForm today={today} />
        {reminders.length > 0 ? (
          <ul className="mt-3 divide-y">
            {reminders.map((r) => (
              <ReminderItem
                key={r.id}
                reminder={{
                  id: r.id,
                  title: r.title,
                  notes: r.notes,
                  enabled: r.enabled,
                  when: r.next_run_at ? formatWhen(r.next_run_at, today, r.timezone) : null,
                  recurrence: RECURRENCE_LABEL[r.recurrence],
                  lastSent: r.last_sent_at ? formatWhen(r.last_sent_at, today, r.timezone) : null,
                }}
              />
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-muted">No tienes recordatorios.</p>
        )}
      </Card>
    </>
  );
}
