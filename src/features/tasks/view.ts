import { formatDayShort, formatTime, formatWhen, dateKey } from "@/lib/time";
import type { TaskItemData } from "./task-item";
import type { TaskRow } from "./queries";

export function toTaskItem(
  t: TaskRow,
  opts: {
    userId: string;
    tz: string;
    nowKey: string;
    nowMs: number;
    isAdmin: boolean;
    assigneeName?: string | null;
    showDay?: boolean;
  },
): TaskItemData {
  let whenLabel: string | null = null;
  if (t.due_at) {
    if (t.all_day) whenLabel = opts.showDay ? `${formatDayShort(dateKey(t.due_at, opts.tz))} · todo el día` : "Todo el día";
    else whenLabel = opts.showDay ? formatWhen(t.due_at, opts.nowKey, opts.tz) : formatTime(t.due_at, opts.tz);
  }
  const overdue = Boolean(
    t.due_at &&
      (t.all_day ? dateKey(t.due_at, opts.tz) < opts.nowKey : Date.parse(t.due_at) < opts.nowMs) &&
      (t.status === "pending" || t.status === "in_progress"),
  );
  return {
    id: t.id,
    title: t.title,
    description: t.description,
    priority: t.priority,
    status: t.status,
    whenLabel,
    overdue,
    location: t.location?.label ?? null,
    assigneeName: opts.assigneeName ?? null,
    canDelete: t.created_by === opts.userId || opts.isAdmin,
    assignedByOther: t.created_by !== opts.userId && opts.assigneeName === undefined,
  };
}
