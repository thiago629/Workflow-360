"use client";

import { AlarmClock, Bell, CheckCheck, ClipboardList, FileClock, Loader2, Megaphone, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { idle } from "@/lib/action-result";
import { cn } from "@/lib/utils";
import { markAllNotificationsRead, markNotificationRead } from "./actions";

const ICONS: Record<string, typeof Bell> = {
  task_assigned: ClipboardList,
  reminder: AlarmClock,
  request_pending: FileClock,
  request_resolved: FileClock,
  incident: ShieldAlert,
  announcement: Megaphone,
};

function Pending({ children, className }: { children: React.ReactNode; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={cn("inline-flex items-center gap-1.5 disabled:opacity-50", className)}>
      {pending ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
      {children}
    </button>
  );
}

export function MarkAllRead() {
  const [state, action] = useActionState(markAllNotificationsRead, idle);
  return (
    <form action={action}>
      <Pending className="rounded-xl border px-3 py-1.5 text-sm font-medium hover:bg-surface-muted">
        <CheckCheck className="size-4" aria-hidden /> Marcar todo como leído
      </Pending>
      {state.message && !state.ok ? <p className="text-xs text-danger">{state.message}</p> : null}
    </form>
  );
}

export function NotificationItem({
  n,
}: {
  n: { id: string; type: string; title: string; body: string | null; link: string | null; read: boolean; when: string };
}) {
  const [, action] = useActionState(markNotificationRead, idle);
  const Icon = ICONS[n.type] ?? Bell;
  return (
    <li className={cn("flex gap-3 py-3", !n.read && "")}>
      <span className={cn("mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl", n.read ? "bg-surface-muted text-muted" : "bg-primary-soft text-primary")}>
        <Icon className="size-4" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className={cn("text-sm [overflow-wrap:anywhere]", n.read ? "text-muted" : "font-semibold")}>
          {!n.read ? <span className="mr-1.5 inline-block size-2 rounded-full bg-primary align-middle" aria-label="Sin leer" /> : null}
          {n.title}
        </p>
        {n.body ? <p className="text-sm text-muted [overflow-wrap:anywhere]">{n.body}</p> : null}
        <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-muted">
          <span>{n.when}</span>
          {n.link ? (
            <Link href={n.link} className="font-medium text-primary hover:underline">
              Ver
            </Link>
          ) : null}
          {!n.read ? (
            <form action={action}>
              <input type="hidden" name="id" value={n.id} />
              <Pending className="font-medium hover:text-foreground">Marcar como leído</Pending>
            </form>
          ) : null}
        </div>
      </div>
    </li>
  );
}
