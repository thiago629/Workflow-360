"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { dbErrorMessage, failure, isUuid, success, type ActionResult } from "@/lib/action-result";
import { getSessionContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { isDateKey, isTime, zonedToUtc } from "@/lib/time";
import { fieldErrorsFrom, type FormState } from "@/lib/validation";

const schema = z.object({
  title: z.string().trim().min(1, "Escribe un título").max(200, "Máximo 200 caracteres"),
  notes: z.string().trim().max(2000, "Máximo 2000 caracteres"),
  date: z.string().refine(isDateKey, "Fecha no válida"),
  time: z.string().refine(isTime, "Hora no válida"),
  recurrence: z.enum(["none", "daily", "weekly", "monthly"], { error: "Repetición no válida" }),
});

function refresh() {
  revalidatePath("/app", "layout");
}

export async function createReminder(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await getSessionContext();
  if (!ctx?.active) return { ok: false, message: "Tu sesión ha caducado. Vuelve a iniciar sesión." };
  const raw = {
    title: String(formData.get("title") ?? ""),
    notes: String(formData.get("notes") ?? ""),
    date: String(formData.get("date") ?? ""),
    time: String(formData.get("time") ?? ""),
    recurrence: String(formData.get("recurrence") ?? "none"),
  };
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error), values: raw };
  const tz = ctx.active.timezone;
  const at = zonedToUtc(parsed.data.date, parsed.data.time, tz);
  if (parsed.data.recurrence === "none" && at.getTime() < Date.now()) {
    return { ok: false, fieldErrors: { time: "Esa hora ya ha pasado" }, values: raw };
  }
  const supabase = await createClient();
  const { error } = await supabase.from("reminders").insert({
    user_id: ctx.userId,
    company_id: ctx.active.companyId,
    title: parsed.data.title,
    notes: parsed.data.notes || null,
    remind_at: at.toISOString(),
    recurrence: parsed.data.recurrence,
    timezone: tz,
  });
  if (error) return { ok: false, message: dbErrorMessage(error, "No se pudo crear el recordatorio."), values: raw };
  refresh();
  return { ok: true, at: Date.now(), message: "Recordatorio creado. Te avisaremos en Alertas a la hora indicada." };
}

export async function toggleReminder(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await getSessionContext();
  if (!ctx) return failure("Tu sesión ha caducado.");
  const id = formData.get("id");
  const enabled = formData.get("enabled") === "true";
  if (!isUuid(id)) return failure("Recordatorio no válido.");
  const supabase = await createClient();
  const { data, error } = await supabase.from("reminders").update({ enabled }).eq("id", id).select("id");
  if (error || !data?.length) return failure(dbErrorMessage(error));
  refresh();
  return success();
}

export async function deleteReminder(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await getSessionContext();
  if (!ctx) return failure("Tu sesión ha caducado.");
  const id = formData.get("id");
  if (!isUuid(id)) return failure("Recordatorio no válido.");
  const supabase = await createClient();
  const { data, error } = await supabase.from("reminders").delete().eq("id", id).select("id");
  if (error || !data?.length) return failure(dbErrorMessage(error));
  refresh();
  return success("Recordatorio eliminado.");
}
