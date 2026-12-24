"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { dbErrorMessage, failure, isUuid, success, type ActionResult } from "@/lib/action-result";
import { getSessionContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { fieldErrorsFrom, type FormState } from "@/lib/validation";

const num = (min: number, max: number) =>
  z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : Number(v.replace(",", "."))))
    .refine((v) => v === null || (Number.isFinite(v) && v >= min && v <= max), "Valor fuera de rango");

const schema = z
  .object({
    label: z.string().trim().min(1, "Ponle un nombre").max(160, "Máximo 160 caracteres"),
    address: z.string().trim().max(500, "Máximo 500 caracteres"),
    notes: z.string().trim().max(2000, "Máximo 2000 caracteres"),
    latitude: num(-90, 90),
    longitude: num(-180, 180),
    accuracy: num(0, 100000),
    source: z.enum(["manual", "device_gps"]),
    consent: z.boolean(),
  })
  .refine((v) => (v.latitude === null) === (v.longitude === null), { path: ["latitude"], message: "Indica latitud y longitud, o ninguna" })
  .refine((v) => v.source !== "device_gps" || v.consent, { path: ["consent"], message: "Necesitamos tu consentimiento para guardar tu posición" })
  .refine((v) => v.source !== "device_gps" || v.latitude !== null, { path: ["latitude"], message: "No se obtuvo la posición" });

export async function createLocation(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await getSessionContext();
  if (!ctx?.active?.employeeId) return { ok: false, message: "Tu sesión ha caducado. Vuelve a iniciar sesión." };
  const raw = {
    label: String(formData.get("label") ?? ""),
    address: String(formData.get("address") ?? ""),
    notes: String(formData.get("notes") ?? ""),
    latitude: String(formData.get("latitude") ?? ""),
    longitude: String(formData.get("longitude") ?? ""),
    accuracy: String(formData.get("accuracy") ?? ""),
    source: formData.get("source") === "device_gps" ? "device_gps" : "manual",
    consent: formData.get("consent") === "on",
  };
  const parsed = schema.safeParse(raw);
  const values = { label: raw.label, address: raw.address, notes: raw.notes, latitude: raw.latitude, longitude: raw.longitude };
  if (!parsed.success) return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error), values };
  const d = parsed.data;
  if (!d.address && d.latitude === null) {
    return { ok: false, fieldErrors: { address: "Indica una dirección o usa tu ubicación actual" }, values };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("work_locations").insert({
    company_id: ctx.active.companyId,
    employee_id: ctx.active.employeeId,
    label: d.label,
    address: d.address || null,
    notes: d.notes || null,
    latitude: d.latitude,
    longitude: d.longitude,
    accuracy_m: d.source === "device_gps" ? d.accuracy : null,
    source: d.source,
    consent_given: d.source === "device_gps" ? d.consent : false,
  });
  if (error) return { ok: false, message: dbErrorMessage(error, "No se pudo guardar la ubicación."), values };
  revalidatePath("/app", "layout");
  return { ok: true, at: Date.now(), message: "Ubicación guardada." };
}

export async function deleteLocation(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await getSessionContext();
  if (!ctx) return failure("Tu sesión ha caducado.");
  const id = formData.get("id");
  if (!isUuid(id)) return failure("Ubicación no válida.");
  const supabase = await createClient();
  const { data, error } = await supabase.from("work_locations").delete().eq("id", id).select("id");
  if (error?.code === "23503") return failure("Está asociada a un fichaje o una tarea, así que se conserva en el registro.");
  if (error || !data?.length) return failure(dbErrorMessage(error, "No se pudo eliminar."));
  revalidatePath("/app", "layout");
  return success("Ubicación eliminada.");
}
