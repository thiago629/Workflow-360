"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { dbErrorMessage, failure, isUuid, success, type ActionResult } from "@/lib/action-result";
import { getSessionContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { isDateKey, isTime, zonedToUtc } from "@/lib/time";
import { fieldErrorsFrom, type FormState } from "@/lib/validation";

async function workerContext() {
  const ctx = await getSessionContext();
  if (!ctx?.active?.employeeId) return null;
  return ctx as typeof ctx & { active: NonNullable<typeof ctx.active> & { employeeId: string } };
}

function refresh() {
  revalidatePath("/app", "layout");
}

const optionalUuid = (v: FormDataEntryValue | null) => (isUuid(v) ? v : null);

/**
 * Las acciones de fichaje solo informan de éxito cuando la base de datos ha
 * confirmado el registro: la interfaz nunca da por guardado algo que no lo está.
 * El identificador de petición hace que un reintento no duplique el fichaje.
 */
export async function clockIn(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await workerContext();
  if (!ctx) return failure("Tu sesión ha caducado. Vuelve a iniciar sesión.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("clock_in", {
    p_company_id: ctx.active.companyId,
    p_location_id: optionalUuid(formData.get("locationId")),
    p_client_request_id: optionalUuid(formData.get("requestId")),
  });
  if (error) return failure(dbErrorMessage(error, "No se pudo registrar la entrada. No se ha guardado nada."));
  refresh();
  return success("Entrada registrada.");
}

export async function clockOut(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await workerContext();
  if (!ctx) return failure("Tu sesión ha caducado. Vuelve a iniciar sesión.");
  const sessionId = formData.get("sessionId");
  if (!isUuid(sessionId)) return failure("Jornada no válida.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("clock_out", {
    p_session_id: sessionId,
    p_location_id: optionalUuid(formData.get("locationId")),
  });
  if (error) return failure(dbErrorMessage(error, "No se pudo registrar la salida. Tu jornada sigue abierta."));
  refresh();
  return success("Salida registrada.");
}

export async function startBreak(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await workerContext();
  if (!ctx) return failure("Tu sesión ha caducado. Vuelve a iniciar sesión.");
  const sessionId = formData.get("sessionId");
  const kind = formData.get("kind");
  if (!isUuid(sessionId)) return failure("Jornada no válida.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("start_break", {
    p_session_id: sessionId,
    p_kind: kind === "meal" || kind === "other" ? kind : "break",
    p_client_request_id: optionalUuid(formData.get("requestId")),
  });
  if (error) return failure(dbErrorMessage(error, "No se pudo iniciar la pausa."));
  refresh();
  return success("Pausa iniciada.");
}

export async function endBreak(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await workerContext();
  if (!ctx) return failure("Tu sesión ha caducado. Vuelve a iniciar sesión.");
  const sessionId = formData.get("sessionId");
  if (!isUuid(sessionId)) return failure("Jornada no válida.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("end_break", { p_session_id: sessionId });
  if (error) return failure(dbErrorMessage(error, "No se pudo finalizar la pausa."));
  refresh();
  return success("Pausa finalizada.");
}

/* ------------------------- Solicitudes de corrección ------------------------ */

const correctionSchema = z
  .object({
    sessionId: z.string().optional(),
    date: z.string().refine(isDateKey, "Fecha no válida"),
    start: z.string().refine(isTime, "Hora no válida"),
    end: z.string().refine(isTime, "Hora no válida"),
    reason: z.string().trim().min(5, "Explica el motivo (mínimo 5 caracteres)").max(2000, "Máximo 2000 caracteres"),
  })
  .refine((v) => v.end > v.start, { path: ["end"], message: "La salida debe ser posterior a la entrada" });

export async function requestCorrection(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await workerContext();
  if (!ctx) return { ok: false, message: "Tu sesión ha caducado. Vuelve a iniciar sesión." };
  const raw = {
    sessionId: (formData.get("sessionId") as string) || undefined,
    date: String(formData.get("date") ?? ""),
    start: String(formData.get("start") ?? ""),
    end: String(formData.get("end") ?? ""),
    reason: String(formData.get("reason") ?? ""),
  };
  const values = { date: raw.date, start: raw.start, end: raw.end, reason: raw.reason };
  const parsed = correctionSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error), values };

  const tz = ctx.active.timezone;
  const startsAt = zonedToUtc(parsed.data.date, parsed.data.start, tz);
  const endsAt = zonedToUtc(parsed.data.date, parsed.data.end, tz);
  if (endsAt.getTime() > Date.now() + 60_000) {
    return { ok: false, fieldErrors: { end: "No puedes registrar horas futuras" }, values };
  }
  if (parsed.data.sessionId && !isUuid(parsed.data.sessionId)) return { ok: false, message: "Jornada no válida.", values };

  const supabase = await createClient();
  const { error } = await supabase.from("correction_requests").insert({
    company_id: ctx.active.companyId,
    employee_id: ctx.active.employeeId,
    session_id: parsed.data.sessionId ?? null,
    requested_started_at: startsAt.toISOString(),
    requested_ended_at: endsAt.toISOString(),
    reason: parsed.data.reason,
  });
  if (error) return { ok: false, message: dbErrorMessage(error, "No se pudo enviar la solicitud."), values };
  refresh();
  return { ok: true, message: "Solicitud enviada. Tu responsable la revisará; el registro original no cambia hasta entonces." };
}

export async function cancelCorrection(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await workerContext();
  if (!ctx) return failure("Tu sesión ha caducado.");
  const id = formData.get("id");
  if (!isUuid(id)) return failure("Solicitud no válida.");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("correction_requests")
    .update({ status: "cancelled" })
    .eq("id", id)
    .eq("status", "pending")
    .select("id");
  if (error || !data?.length) return failure(dbErrorMessage(error, "No se pudo cancelar la solicitud."));
  refresh();
  return success("Solicitud cancelada.");
}
