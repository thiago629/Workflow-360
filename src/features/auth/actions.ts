"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { ACTIVE_COMPANY_COOKIE, getSessionContext, homePathFor } from "@/lib/auth/session";
import { getAppUrl } from "@/lib/app-url";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  emailSchema,
  fieldErrorsFrom,
  fullNameSchema,
  passwordSchema,
  safeNextPath,
  type FormState,
} from "@/lib/validation";

const GENERIC_ERROR = "No se ha podido completar la operación. Inténtalo de nuevo en unos segundos.";

async function setActiveCompany(companyId: string) {
  (await cookies()).set(ACTIVE_COMPANY_COOKIE, companyId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
}

/* ------------------------------------------------------------------ login */

const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, { error: "Introduce tu contraseña" }),
});

export async function signIn(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = signInSchema.safeParse(Object.fromEntries(formData));
  const values = { email: String(formData.get("email") ?? "") };
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error), values };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    if (error.status === 429) return { message: "Demasiados intentos. Espera unos minutos y vuelve a probar.", values };
    // Mensaje genérico: no revela si el correo existe.
    return { message: "Correo o contraseña incorrectos.", values };
  }
  await supabase.rpc("record_auth_event", { p_action: "auth.login" });
  redirect(safeNextPath(formData.get("next")) ?? "/");
}

export async function signOut(formData?: FormData): Promise<void> {
  const supabase = await createClient();
  await supabase.rpc("record_auth_event", { p_action: "auth.logout" });
  await supabase.auth.signOut();
  (await cookies()).delete(ACTIVE_COMPANY_COOKIE);
  // Solo se permite volver a una invitación (p. ej. al cambiar de cuenta para aceptarla).
  const returnTo = safeNextPath(formData?.get("returnTo"));
  redirect(returnTo?.startsWith("/invitacion/") ? returnTo : "/login");
}

/* ------------------------------------------------------- recuperar acceso */

export async function requestPasswordReset(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = emailSchema.safeParse(formData.get("email"));
  if (!parsed.success) {
    return { fieldErrors: { email: parsed.error.issues[0].message }, values: { email: String(formData.get("email") ?? "") } };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data, {
    redirectTo: `${await getAppUrl()}/auth/confirm?next=/restablecer`,
  });
  if (error?.status === 429) {
    return { message: "Has solicitado demasiados correos. Espera unos minutos." };
  }
  // Misma respuesta exista o no la cuenta.
  return {
    ok: true,
    message: "Si existe una cuenta con ese correo, recibirás un enlace para crear una nueva contraseña.",
  };
}

const newPasswordSchema = z
  .object({ password: passwordSchema, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], error: "Las contraseñas no coinciden" });

export async function setNewPassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = newPasswordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error) };

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) return { message: "El enlace ha caducado. Solicita uno nuevo." };

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    return {
      message:
        error.code === "same_password"
          ? "La nueva contraseña debe ser distinta de la anterior."
          : error.code === "weak_password"
            ? "La contraseña es demasiado débil."
            : GENERIC_ERROR,
    };
  }
  redirect("/");
}

const changePasswordSchema = z
  .object({ current: z.string().min(1, { error: "Introduce tu contraseña actual" }), password: passwordSchema, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], error: "Las contraseñas no coinciden" });

export async function changePassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = changePasswordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error) };
  const ctx = await getSessionContext();
  if (!ctx) redirect("/login");

  const supabase = await createClient();
  // Reautenticación: confirma que quien cambia la contraseña conoce la actual.
  const check = await supabase.auth.signInWithPassword({ email: ctx.email, password: parsed.data.current });
  if (check.error) return { fieldErrors: { current: "La contraseña actual no es correcta" } };

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    return { message: error.code === "same_password" ? "La nueva contraseña debe ser distinta de la actual." : GENERIC_ERROR };
  }
  return { ok: true, message: "Contraseña actualizada." };
}

/* ------------------------------------------------------------ invitaciones */

type InvitationPreview = {
  company_name: string;
  email: string;
  role: string;
  role_label: string;
  expires_at: string;
  state: "valid" | "expired" | "accepted" | "revoked" | "company_inactive";
};

export async function getInvitationPreview(token: string): Promise<InvitationPreview | null> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("get_invitation_preview", { p_token: token });
  return (data as InvitationPreview[] | null)?.[0] ?? null;
}

const newAccountSchema = z
  .object({ fullName: fullNameSchema, password: passwordSchema, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], error: "Las contraseñas no coinciden" });

/** Crea la cuenta de una persona invitada y la une a la empresa. */
export async function acceptInvitationWithNewAccount(
  token: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = newAccountSchema.safeParse(Object.fromEntries(formData));
  const values = { fullName: String(formData.get("fullName") ?? "") };
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error), values };

  const preview = await getInvitationPreview(token);
  if (!preview || preview.state !== "valid") return { message: "La invitación no es válida o ha caducado.", values };

  // El token llegó al correo invitado: eso verifica la dirección.
  const admin = createAdminClient();
  const created = await admin.auth.admin.createUser({
    email: preview.email,
    password: parsed.data.password,
    email_confirm: true,
    user_metadata: { full_name: parsed.data.fullName },
  });
  if (created.error) {
    if (created.error.code === "email_exists") {
      return { message: "Ya existe una cuenta con este correo. Inicia sesión para aceptar la invitación.", values };
    }
    if (created.error.code === "weak_password") return { fieldErrors: { password: "La contraseña es demasiado débil" }, values };
    return { message: GENERIC_ERROR, values };
  }

  const supabase = await createClient();
  const signedIn = await supabase.auth.signInWithPassword({ email: preview.email, password: parsed.data.password });
  if (signedIn.error) return { message: GENERIC_ERROR };

  const accepted = await supabase.rpc("accept_invitation", { p_token: token }).single<{ company_id: string }>();
  if (accepted.error) return { message: accepted.error.message };
  await supabase.rpc("record_auth_event", { p_action: "auth.login" });
  await setActiveCompany(accepted.data.company_id);
  redirect("/");
}

/** Une a la empresa a alguien que ya tiene cuenta y ha iniciado sesión. */
export async function acceptInvitationAsCurrentUser(token: string): Promise<FormState> {
  const supabase = await createClient();
  const accepted = await supabase.rpc("accept_invitation", { p_token: token }).single<{ company_id: string }>();
  if (accepted.error) return { message: accepted.error.message };
  await setActiveCompany(accepted.data.company_id);
  redirect("/");
}

/* ------------------------------------------------------ empresa y perfil */

export async function switchCompany(formData: FormData): Promise<void> {
  const ctx = await getSessionContext();
  if (!ctx) redirect("/login");
  const target = ctx.memberships.find((m) => m.companyId === formData.get("companyId"));
  if (!target) redirect(homePathFor(ctx));
  await setActiveCompany(target.companyId);
  const stay = safeNextPath(formData.get("returnTo"));
  const home = target.role === "worker" ? "/app" : "/admin";
  redirect(stay && stay.startsWith(home) ? stay : home);
}

export async function completeOnboarding(): Promise<void> {
  const supabase = await createClient();
  await supabase.rpc("complete_onboarding");
  redirect("/app");
}

export async function updateProfile(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = fullNameSchema.safeParse(formData.get("fullName"));
  if (!parsed.success) {
    return { fieldErrors: { fullName: parsed.error.issues[0].message }, values: { fullName: String(formData.get("fullName") ?? "") } };
  }
  const ctx = await getSessionContext();
  if (!ctx) redirect("/login");
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ full_name: parsed.data }).eq("id", ctx.userId);
  if (error) return { message: GENERIC_ERROR };
  revalidatePath("/", "layout");
  return { ok: true, message: "Datos guardados." };
}
