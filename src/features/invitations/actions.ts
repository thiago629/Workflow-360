"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth/session";
import { getAppUrl } from "@/lib/app-url";
import { isMailConfigured, sendInvitationEmail } from "@/lib/mail";
import { ROLE_LABELS } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { emailSchema, fieldErrorsFrom, type FormState } from "@/lib/validation";

export type InviteState = FormState & {
  link?: string;
  email?: string;
  emailSent?: boolean;
};

const inviteSchema = z.object({
  email: emailSchema,
  role: z.enum(["worker", "manager", "admin"], { error: "Elige un rol" }),
  departmentId: z.union([z.uuid(), z.literal("")]).optional(),
  managerId: z.union([z.uuid(), z.literal("")]).optional(),
});

/** Crea una invitación en la empresa activa y la envía por correo si hay SMTP. */
export async function inviteMember(_prev: InviteState, formData: FormData): Promise<InviteState> {
  const ctx = await getSessionContext();
  if (!ctx?.active || ctx.active.role !== "admin") {
    return { message: "Solo un administrador puede invitar en esta empresa." };
  }
  const parsed = inviteSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error) };
  const { email, role, departmentId, managerId } = parsed.data;

  const supabase = await createClient();
  // La autorización y el límite del plan se comprueban otra vez en la base de datos.
  const { data, error } = await supabase
    .rpc("create_invitation", {
      p_company_id: ctx.active.companyId,
      p_email: email,
      p_role: role,
      p_department_id: departmentId || null,
      p_manager_id: managerId || null,
    })
    .single<{ invitation_id: string; token: string; expires_at: string }>();

  if (error) {
    if (error.code === "23505") return { fieldErrors: { email: "Ya hay una invitación pendiente para este correo" } };
    return { message: error.message };
  }

  const link = `${await getAppUrl()}/invitacion/${data.token}`;
  let emailSent = false;
  if (isMailConfigured()) {
    try {
      await sendInvitationEmail({
        to: email,
        companyName: ctx.active.companyName,
        inviterName: ctx.fullName || ctx.email,
        roleLabel: ROLE_LABELS[role],
        link,
        expiresAt: new Date(data.expires_at),
      });
      emailSent = true;
    } catch (e) {
      console.error("Error enviando la invitación por correo", e instanceof Error ? e.message : e);
    }
  }

  revalidatePath("/admin", "layout");
  return {
    ok: true,
    email,
    link,
    emailSent,
    message: emailSent
      ? `Invitación enviada a ${email}.`
      : `Invitación creada. ${isMailConfigured() ? "No se pudo enviar el correo" : "El envío de correo no está configurado"}: comparte el enlace manualmente.`,
  };
}

export async function revokeInvitation(formData: FormData): Promise<void> {
  const id = z.uuid().safeParse(formData.get("invitationId"));
  if (!id.success) return;
  const supabase = await createClient();
  await supabase.rpc("revoke_invitation", { p_invitation_id: id.data });
  revalidatePath("/admin", "layout");
}
