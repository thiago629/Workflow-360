"use server";

import { revalidatePath } from "next/cache";
import { dbErrorMessage, failure, isUuid, success, type ActionResult } from "@/lib/action-result";
import { getSessionContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

function refresh() {
  revalidatePath("/app", "layout");
  revalidatePath("/admin", "layout");
}

export async function markNotificationRead(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await getSessionContext();
  if (!ctx) return failure("Tu sesión ha caducado.");
  const id = formData.get("id");
  if (!isUuid(id)) return failure("Aviso no válido.");
  const supabase = await createClient();
  const { error } = await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id).is("read_at", null);
  if (error) return failure(dbErrorMessage(error));
  refresh();
  return success();
}

export async function markAllNotificationsRead(): Promise<ActionResult> {
  const ctx = await getSessionContext();
  if (!ctx) return failure("Tu sesión ha caducado.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("mark_all_notifications_read");
  if (error) return failure(dbErrorMessage(error));
  refresh();
  return success("Todo marcado como leído.");
}
