import type { Metadata } from "next";
import { Suspense } from "react";
import { Bell } from "lucide-react";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/ui/page-header";
import { Card, CardHeader } from "@/components/ui/primitives";
import { AnnouncementForm } from "@/features/admin/admin-forms";
import { MarkAllRead, NotificationItem } from "@/features/notifications/notification-ui";
import { getNotifications } from "@/features/notifications/queries";
import { requireAdminArea } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";
import { currentTimeMs, dateKey, formatWhen } from "@/lib/time";

export const metadata: Metadata = { title: "Notificaciones" };

export default function AdminNotificationsPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Notificaciones" description="Tus avisos y comunicados para el equipo." />
      <Suspense fallback={<PageSkeleton />}>
        <Notifications />
      </Suspense>
    </div>
  );
}

async function Notifications() {
  const ctx = await requireAdminArea();
  const tz = ctx.active.timezone;
  const today = dateKey(new Date(currentTimeMs()), tz);
  const supabase = await createClient();
  const [items, { data: sent }] = await Promise.all([
    getNotifications(ctx.userId, 50),
    supabase
      .from("audit_logs")
      .select("id, occurred_at, metadata")
      .eq("company_id", ctx.active.companyId)
      .eq("action", "announcement.sent")
      .order("occurred_at", { ascending: false })
      .limit(10),
  ]);
  const unread = items.filter((n) => !n.read_at).length;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
      <Card>
        <CardHeader title="Mis avisos" description={unread ? `${unread} sin leer` : "Todo leído"} action={unread ? <MarkAllRead /> : null} />
        {items.length ? (
          <ul className="divide-y">
            {items.map((n) => (
              <NotificationItem key={n.id} n={{ id: n.id, title: n.title, body: n.body, link: n.link, read: Boolean(n.read_at), when: formatWhen(n.created_at, today, tz), type: n.type }} />
            ))}
          </ul>
        ) : (
          <EmptyState icon={<Bell className="size-6" aria-hidden />} title="Sin avisos" text="Aquí verás correcciones pendientes, tareas y avisos automáticos." />
        )}
      </Card>
      <div className="space-y-6">
        <Card>
          <CardHeader title="Enviar comunicado" description="Llega como aviso en la app (y al móvil si la persona activó las notificaciones)." />
          <AnnouncementForm isAdmin={ctx.active.role === "admin" || ctx.isSuperadmin} />
        </Card>
        {sent?.length ? (
          <Card>
            <CardHeader title="Comunicados enviados" />
            <ul className="divide-y text-sm">
              {sent.map((s) => {
                const m = s.metadata as { title?: string; recipients?: number };
                return (
                  <li key={s.id} className="flex justify-between gap-3 py-2.5">
                    <span className="min-w-0 truncate font-medium">{m.title}</span>
                    <span className="shrink-0 text-xs text-muted">{m.recipients} pers. · {formatWhen(s.occurred_at, today, tz)}</span>
                  </li>
                );
              })}
            </ul>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
