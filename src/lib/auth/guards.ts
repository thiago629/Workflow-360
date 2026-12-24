import "server-only";
import { redirect } from "next/navigation";
import { canUseAdmin, requireSession, type Membership, type SessionContext } from "./session";

/** Espacio del trabajador: requiere ficha de empleado activa en la empresa activa. */
export async function requireWorkerArea(): Promise<SessionContext & { active: Membership & { employeeId: string } }> {
  const ctx = await requireSession();
  if (!ctx.active) redirect("/sin-empresa");
  if (!ctx.active.employeeId) redirect("/admin");
  return ctx as SessionContext & { active: Membership & { employeeId: string } };
}

/** Panel: administradores y responsables de la empresa activa (o superadmin). */
export async function requireAdminArea(): Promise<SessionContext & { active: Membership }> {
  const ctx = await requireSession();
  if (!ctx.active) redirect("/sin-empresa");
  if (!canUseAdmin(ctx.active)) redirect("/app");
  return ctx as SessionContext & { active: Membership };
}
