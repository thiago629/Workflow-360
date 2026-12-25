import "server-only";
import { createClient } from "@/lib/supabase/server";

export type ReminderRow = {
  id: string;
  title: string;
  notes: string | null;
  remind_at: string;
  recurrence: "none" | "daily" | "weekly" | "monthly";
  timezone: string;
  enabled: boolean;
  next_run_at: string | null;
  last_sent_at: string | null;
};

export async function getMyReminders(userId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("reminders")
    .select("id, title, notes, remind_at, recurrence, timezone, enabled, next_run_at, last_sent_at")
    .eq("user_id", userId)
    .order("next_run_at", { ascending: true, nullsFirst: false })
    .limit(100)
    .returns<ReminderRow[]>();
  if (error) throw new Error("No se pudieron cargar los recordatorios");
  return data;
}

export const RECURRENCE_LABEL = {
  none: "Una vez",
  daily: "Cada día",
  weekly: "Cada semana",
  monthly: "Cada mes",
} as const;
