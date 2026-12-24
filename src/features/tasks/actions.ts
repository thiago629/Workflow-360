"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { dbErrorMessage, failure, isUuid, success, type ActionResult } from "@/lib/action-result";
import { getSessionContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { isDateKey, isTime, zonedToUtc } from "@/lib/time";
import { fieldErrorsFrom, type FormState } from "@/lib/validation";

const taskSchema = z
  .object({
    title: z.string().trim().min(1, "Escribe un título").max(200, "Máximo 200 caracteres"),
    description: z.string().trim().max(5000, "Máximo 5000 caracteres"),
    priority: z.enum(["low", "medium", "high", "urgent"], { error: "Prioridad no válida" }),
    date: z.string().refine((v) => v === "" || isDateKey(v), "Fecha no válida"),
    time: z.string().refine((v) => v === "" || isTime(v), "Hora no válida"),
    assignee: z.string().refine((v) => v === "" || isUuid(v), "Persona no válida"),
  })
  .refine((v) => !(v.time && !v.date), { path: ["date"], message: "Indica la fecha" });

function refreshAll() {
  revalidatePath("/app", "layout");
  revalidatePath("/admin", "layout");
}

export async function createTask(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await getSessionContext();
  if (!ctx?.active) return { ok: false, message: "Tu sesión ha caducado. Vuelve a iniciar sesión." };
  const raw = {
    title: String(formData.get("title") ?? ""),
    description: String(formData.get("description") ?? ""),
    priority: String(formData.get("priority") ?? "medium"),
    date: String(formData.get("date") ?? ""),
    time: String(formData.get("time") ?? ""),
    assignee: String(formData.get("assignee") ?? ""),
  };
  const parsed = taskSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error), values: raw };

  const assignee = parsed.data.assignee || ctx.active.employeeId;
  if (!assignee) return { ok: false, fieldErrors: { assignee: "Elige a quién se asigna" }, values: raw };

  const { date, time } = parsed.data;
  const dueAt = date ? zonedToUtc(date, time || "00:00", ctx.active.timezone).toISOString() : null;

  const supabase = await createClient();
  const { error } = await supabase.from("tasks").insert({
    company_id: ctx.active.companyId,
    title: parsed.data.title,
    description: parsed.data.description || null,
    priority: parsed.data.priority,
    due_at: dueAt,
    all_day: Boolean(date && !time),
    assignee_employee_id: assignee,
    created_by: ctx.userId,
  });
  if (error) return { ok: false, message: dbErrorMessage(error, "No se pudo crear la tarea."), values: raw };
  refreshAll();
  return { ok: true, at: Date.now(), message: "Tarea creada." };
}

const STATUSES = ["pending", "in_progress", "done", "cancelled"] as const;

export async function setTaskStatus(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await getSessionContext();
  if (!ctx) return failure("Tu sesión ha caducado.");
  const id = formData.get("id");
  const status = formData.get("status");
  if (!isUuid(id) || !STATUSES.includes(status as (typeof STATUSES)[number])) return failure("Datos no válidos.");
  const supabase = await createClient();
  const { data, error } = await supabase.from("tasks").update({ status }).eq("id", id).select("id");
  if (error || !data?.length) return failure(dbErrorMessage(error, "No se pudo actualizar la tarea."));
  refreshAll();
  return success();
}

export async function deleteTask(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await getSessionContext();
  if (!ctx) return failure("Tu sesión ha caducado.");
  const id = formData.get("id");
  if (!isUuid(id)) return failure("Tarea no válida.");
  const supabase = await createClient();
  const { data, error } = await supabase.from("tasks").delete().eq("id", id).select("id");
  if (error || !data?.length) return failure(dbErrorMessage(error, "Solo puede borrarla quien la creó o un administrador."));
  refreshAll();
  return success("Tarea eliminada.");
}
