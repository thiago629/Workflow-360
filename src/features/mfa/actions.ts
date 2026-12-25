"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { failure, isUuid, success, type ActionResult } from "@/lib/action-result";
import { getSessionContext } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath, type FormState } from "@/lib/validation";

const CODE = /^\d{6}$/;

export type EnrollState = FormState & { factorId?: string; qr?: string; secret?: string };

/** Paso 1: crea un factor TOTP pendiente y devuelve el QR para la app de autenticación. */
export async function startTotpEnroll(): Promise<EnrollState> {
  const ctx = await getSessionContext();
  if (!ctx) return { ok: false, message: "Tu sesión ha caducado." };
  const supabase = await createClient();
  // Limpia intentos anteriores que no se llegaron a confirmar.
  const { data: list } = await supabase.auth.mfa.listFactors();
  for (const f of list?.all ?? []) {
    if (f.factor_type === "totp" && f.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: f.id });
  }
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    friendlyName: `App de autenticación ${new Date().toISOString().slice(0, 10)}`,
    issuer: "WORKFLOW 360",
  });
  if (error || !data) return { ok: false, message: "No se pudo iniciar la activación. Inténtalo de nuevo." };
  return { ok: true, factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
}

/** Paso 2: confirma con el primer código de 6 cifras. La sesión pasa a estar verificada (aal2). */
export async function confirmTotpEnroll(prev: EnrollState, formData: FormData): Promise<EnrollState> {
  const code = String(formData.get("code") ?? "").replace(/\s/g, "");
  const factorId = String(formData.get("factorId") ?? "");
  if (!CODE.test(code)) return { ...prev, ok: true, fieldErrors: { code: "Escribe el código de 6 cifras" } };
  const supabase = await createClient();
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
  if (error) return { ...prev, ok: true, fieldErrors: { code: "Código incorrecto o caducado. Prueba con el siguiente." } };
  revalidatePath("/", "layout");
  return { ok: true, at: Date.now(), message: "Doble factor activado. A partir de ahora te pediremos un código al entrar." };
}

/** Al iniciar sesión: comprueba el código y continúa. */
export async function verifyMfa(_prev: FormState, formData: FormData): Promise<FormState> {
  const next = safeNextPath(formData.get("next")) ?? "/";
  const supabase = await createClient();
  const { data: list } = await supabase.auth.mfa.listFactors();
  const factor = list?.totp.find((f) => f.status === "verified");
  if (!factor) {
    // El factor se quitó (código de recuperación o administrador): renueva la sesión para que lo sepa.
    await supabase.auth.refreshSession();
    redirect(next);
  }
  const code = String(formData.get("code") ?? "").replace(/\s/g, "");
  if (!CODE.test(code)) return { fieldErrors: { code: "Escribe el código de 6 cifras" } };
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
  if (error) {
    if (error.status === 429) return { message: "Demasiados intentos. Espera unos minutos." };
    return { fieldErrors: { code: "Código incorrecto o caducado. Prueba con el siguiente." } };
  }
  await supabase.rpc("record_auth_event", { p_action: "auth.mfa_verified" });
  redirect(next);
}

/** Quitar un factor: Supabase exige una sesión verificada (aal2) para hacerlo. */
export async function removeFactor(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await getSessionContext();
  if (!ctx) return failure("Tu sesión ha caducado.");
  if (ctx.active?.requireMfaAdmins && (ctx.active.role === "admin" || ctx.isSuperadmin)) {
    return failure("Tu empresa exige el doble factor a los administradores: no se puede desactivar.");
  }
  const factorId = String(formData.get("factorId") ?? "");
  const supabase = await createClient();
  const { error } = await supabase.auth.mfa.unenroll({ factorId });
  if (error) return failure("No se pudo desactivar. Vuelve a entrar con tu código e inténtalo otra vez.");
  revalidatePath("/", "layout");
  return success("Doble factor desactivado.");
}

/* ------------------------------------------------------- códigos de recuperación */

export type RecoveryCodesState = { ok?: boolean; message?: string; codes?: string[] };

/** Borra todos los factores de una persona con la API de Auth (tras autorizarlo en la BD). */
async function deleteAllFactors(userId: string): Promise<boolean> {
  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.mfa.listFactors({ userId });
  if (error) return false;
  for (const f of data?.factors ?? []) {
    const { error: delError } = await admin.auth.admin.mfa.deleteFactor({ id: f.id, userId });
    if (delError) return false;
  }
  return true;
}

/** Genera 10 códigos nuevos. Solo se muestran esta vez. */
export async function generateRecoveryCodes(): Promise<RecoveryCodesState> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("generate_mfa_recovery_codes");
  if (error || !Array.isArray(data)) {
    return { ok: false, message: error?.message ?? "No se pudieron generar los códigos." };
  }
  revalidatePath("/doble-factor");
  return { ok: true, codes: data as string[] };
}

/** Al iniciar sesión sin el móvil: un código de recuperación válido quita el doble factor. */
export async function redeemRecoveryCode(_prev: FormState, formData: FormData): Promise<FormState> {
  const code = String(formData.get("recoveryCode") ?? "").trim();
  if (!/^[0-9a-fA-F]{4}[- ]?[0-9a-fA-F]{4}[- ]?[0-9a-fA-F]{4}[- ]?[0-9a-fA-F]{4}$/.test(code)) {
    return { fieldErrors: { recoveryCode: "Escribe un código como 1a2b-3c4d-5e6f-7a8b" } };
  }
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) redirect("/login");
  const { data, error } = await supabase.rpc("use_mfa_recovery_code", { p_code: code });
  if (error) return { message: error.hint === "rate_limited" ? error.message : "No se pudo comprobar el código. Inténtalo de nuevo." };
  if (data !== true) return { fieldErrors: { recoveryCode: "Código incorrecto o ya usado." } };
  if (!(await deleteAllFactors(userId))) {
    return { message: "El código es válido, pero no se pudo quitar el doble factor. Pide ayuda a tu administrador." };
  }
  await supabase.auth.refreshSession();
  revalidatePath("/", "layout");
  redirect("/doble-factor?recuperado=1");
}

/** Un administrador restablece el doble factor de alguien de su empresa (móvil perdido). */
export async function resetEmployeeMfa(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const employeeId = String(formData.get("employeeId") ?? "");
  if (!isUuid(employeeId)) return failure("Persona no válida.");
  const supabase = await createClient();
  const { data: userId, error } = await supabase.rpc("authorize_mfa_reset", { p_employee_id: employeeId });
  if (error || typeof userId !== "string") return failure(error?.message ?? "No autorizado.");
  if (!(await deleteAllFactors(userId))) return failure("No se pudo quitar el doble factor. Inténtalo de nuevo.");
  revalidatePath(`/admin/trabajadores/${employeeId}`);
  redirect(`/admin/trabajadores/${employeeId}?mfa=restablecido`);
}
