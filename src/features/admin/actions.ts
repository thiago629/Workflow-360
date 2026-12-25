"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { dbErrorMessage, failure, isUuid, success, type ActionResult } from "@/lib/action-result";
import { getSessionContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { fieldErrorsFrom, type FormState } from "@/lib/validation";
import { TIMEZONES } from "./constants";


function refresh() {
  revalidatePath("/admin", "layout");
  revalidatePath("/app", "layout");
}

async function adminContext() {
  const ctx = await getSessionContext();
  if (!ctx?.active) return null;
  if (ctx.active.role !== "admin" && !ctx.isSuperadmin) return null;
  return ctx as typeof ctx & { active: NonNullable<typeof ctx.active> };
}

// -----------------------------------------------------------------------------
// Empresa
// -----------------------------------------------------------------------------
const companySchema = z.object({
  name: z.string().trim().min(2, "Mínimo 2 caracteres").max(160),
  legalName: z.string().trim().max(200),
  taxId: z
    .string()
    .trim()
    .toUpperCase()
    .refine((v) => v === "" || /^[A-Z0-9-]{8,15}$/.test(v), "CIF/NIF no válido"),
  timezone: z.enum(TIMEZONES, { error: "Zona horaria no válida" }),
  openSessionHours: z.coerce.number().int().min(4, "Entre 4 y 24 horas").max(24, "Entre 4 y 24 horas"),
  requireMfa: z.enum(["on", ""]),
});

export async function updateCompany(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await adminContext();
  if (!ctx) return { ok: false, message: "Solo un administrador puede cambiar los datos de la empresa." };
  const raw = Object.fromEntries(["name", "legalName", "taxId", "timezone", "openSessionHours", "requireMfa"].map((k) => [k, String(formData.get(k) ?? "")]));
  const parsed = companySchema.safeParse(raw);
  if (!parsed.success) return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error), values: raw };

  if (parsed.data.requireMfa === "on" && !ctx.mfa.enabled) {
    return { ok: false, fieldErrors: { requireMfa: "Activa primero tu propio doble factor." }, values: raw };
  }
  const supabase = await createClient();
  const { data: current, error: readError } = await supabase.from("companies").select("settings").eq("id", ctx.active.companyId).single();
  if (readError) return { ok: false, message: "No se pudo leer la empresa.", values: raw };
  const settings = { ...(current.settings as Record<string, unknown>), open_session_alert_hours: parsed.data.openSessionHours,
    require_mfa_admins: parsed.data.requireMfa === "on",
  };

  const { error } = await supabase
    .from("companies")
    .update({
      name: parsed.data.name,
      legal_name: parsed.data.legalName || null,
      tax_id: parsed.data.taxId || null,
      timezone: parsed.data.timezone,
      settings,
    })
    .eq("id", ctx.active.companyId);
  if (error) return { ok: false, message: dbErrorMessage(error, "No se pudo guardar."), values: raw };
  refresh();
  return { ok: true, at: Date.now(), message: "Datos de la empresa guardados." };
}

// -----------------------------------------------------------------------------
// Departamentos
// -----------------------------------------------------------------------------
export async function createDepartment(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await adminContext();
  if (!ctx) return { ok: false, message: "Solo un administrador puede crear departamentos." };
  const name = String(formData.get("name") ?? "").trim();
  const manager = String(formData.get("manager") ?? "");
  if (name.length < 2 || name.length > 120) return { ok: false, fieldErrors: { name: "Entre 2 y 120 caracteres" }, values: { name, manager } };
  if (manager && !isUuid(manager)) return { ok: false, fieldErrors: { manager: "Persona no válida" }, values: { name, manager } };
  const supabase = await createClient();
  const { error } = await supabase
    .from("departments")
    .insert({ company_id: ctx.active.companyId, name, manager_employee_id: manager || null });
  if (error) {
    if (error.code === "23505") return { ok: false, fieldErrors: { name: "Ya existe un departamento con ese nombre" }, values: { name, manager } };
    return { ok: false, message: dbErrorMessage(error, "No se pudo crear."), values: { name, manager } };
  }
  refresh();
  return { ok: true, at: Date.now(), message: `Departamento «${name}» creado.` };
}

export async function deleteDepartment(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await adminContext();
  if (!ctx) return failure("Solo un administrador puede borrar departamentos.");
  const id = formData.get("id");
  if (!isUuid(id)) return failure("Departamento no válido.");
  const supabase = await createClient();
  const { error, count } = await supabase.from("departments").delete({ count: "exact" }).eq("id", id);
  if (error) {
    if (error.code === "23503") return failure("Tiene personas asignadas: muévelas a otro departamento antes de borrarlo.");
    return failure(dbErrorMessage(error, "No se pudo borrar."));
  }
  if (!count) return failure("No se encontró el departamento.");
  refresh();
  return success("Departamento borrado.");
}

// -----------------------------------------------------------------------------
// Personas
// -----------------------------------------------------------------------------
const employeeSchema = z.object({
  id: z.uuid(),
  role: z.enum(["worker", "manager", "admin"], { error: "Rol no válido" }),
  departmentId: z.union([z.uuid(), z.literal("")]),
  managerId: z.union([z.uuid(), z.literal("")]),
  jobTitle: z.string().trim().max(120, "Máximo 120 caracteres"),
  status: z.enum(["active", "inactive"]),
});

export async function updateEmployee(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await adminContext();
  if (!ctx) return { ok: false, message: "Solo un administrador puede editar personas." };
  const raw = Object.fromEntries(["id", "role", "departmentId", "managerId", "jobTitle", "status"].map((k) => [k, String(formData.get(k) ?? "")]));
  const parsed = employeeSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error), values: raw };
  if (parsed.data.managerId === parsed.data.id) return { ok: false, fieldErrors: { managerId: "No puede ser su propio responsable" }, values: raw };

  const supabase = await createClient();
  const { error, count } = await supabase
    .from("employees")
    .update(
      {
        role: parsed.data.role,
        department_id: parsed.data.departmentId || null,
        manager_id: parsed.data.managerId || null,
        job_title: parsed.data.jobTitle || null,
        status: parsed.data.status,
      },
      { count: "exact" },
    )
    .eq("id", parsed.data.id)
    .eq("company_id", ctx.active.companyId);
  if (error) return { ok: false, message: dbErrorMessage(error, "No se pudo guardar."), values: raw };
  if (!count) return { ok: false, message: "No tienes permiso para editar a esta persona.", values: raw };
  refresh();
  return { ok: true, at: Date.now(), message: "Cambios guardados. Quedan registrados en la auditoría." };
}

// -----------------------------------------------------------------------------
// Comunicados
// -----------------------------------------------------------------------------
export async function sendAnnouncement(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await getSessionContext();
  if (!ctx?.active || ctx.active.role === "worker") return { ok: false, message: "No tienes permiso para enviar comunicados." };
  const raw = { title: String(formData.get("title") ?? "").trim(), body: String(formData.get("body") ?? "").trim(), role: String(formData.get("role") ?? "") };
  if (raw.title.length < 3 || raw.title.length > 160) return { ok: false, fieldErrors: { title: "Entre 3 y 160 caracteres" }, values: raw };
  if (raw.body.length > 2000) return { ok: false, fieldErrors: { body: "Máximo 2000 caracteres" }, values: raw };
  if (raw.role && !["worker", "manager", "admin"].includes(raw.role)) return { ok: false, fieldErrors: { role: "Destinatarios no válidos" }, values: raw };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("send_announcement", {
    p_company_id: ctx.active.companyId,
    p_title: raw.title,
    p_body: raw.body || null,
    p_role: raw.role || null,
  });
  if (error) return { ok: false, message: dbErrorMessage(error, "No se pudo enviar."), values: raw };
  refresh();
  const n = Number(data ?? 0);
  return n === 0
    ? { ok: false, message: "No hay ninguna persona que cumpla ese filtro: no se ha enviado nada.", values: raw }
    : { ok: true, at: Date.now(), message: `Comunicado enviado a ${n} ${n === 1 ? "persona" : "personas"}.` };
}

// -----------------------------------------------------------------------------
// Empresas (superadministrador)
// -----------------------------------------------------------------------------
const newCompanySchema = z.object({
  name: z.string().trim().min(2, "Mínimo 2 caracteres").max(160),
  organizationId: z.union([z.uuid(), z.literal("")]),
  organizationName: z.string().trim().max(160),
  timezone: z.enum(TIMEZONES, { error: "Zona horaria no válida" }),
});

export async function createCompany(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await getSessionContext();
  if (!ctx?.isSuperadmin) return { ok: false, message: "Solo el superadministrador puede crear empresas." };
  const raw = Object.fromEntries(["name", "organizationId", "organizationName", "timezone"].map((k) => [k, String(formData.get(k) ?? "")]));
  const parsed = newCompanySchema.safeParse(raw);
  if (!parsed.success) return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error), values: raw };
  const supabase = await createClient();

  let organizationId = parsed.data.organizationId;
  if (!organizationId) {
    const orgName = parsed.data.organizationName || parsed.data.name;
    if (orgName.length < 2) return { ok: false, fieldErrors: { organizationName: "Mínimo 2 caracteres" }, values: raw };
    const { data, error } = await supabase.from("organizations").insert({ name: orgName }).select("id").single();
    if (error) return { ok: false, message: dbErrorMessage(error, "No se pudo crear la organización."), values: raw };
    organizationId = data.id;
  }
  const { error } = await supabase
    .from("companies")
    .insert({ organization_id: organizationId, name: parsed.data.name, timezone: parsed.data.timezone });
  if (error) return { ok: false, message: dbErrorMessage(error, "No se pudo crear la empresa."), values: raw };
  refresh();
  return { ok: true, at: Date.now(), message: `Empresa «${parsed.data.name}» creada. Cámbiate a ella en el selector para invitar a su administrador.` };
}

export async function setCompanyStatus(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await getSessionContext();
  if (!ctx?.isSuperadmin) return failure("Solo el superadministrador puede activar o desactivar empresas.");
  const id = formData.get("id");
  const status = formData.get("status");
  if (!isUuid(id) || (status !== "active" && status !== "inactive")) return failure("Datos no válidos.");
  const supabase = await createClient();
  const { error } = await supabase.from("companies").update({ status }).eq("id", id);
  if (error) return failure(dbErrorMessage(error, "No se pudo cambiar el estado."));
  refresh();
  return success(status === "active" ? "Empresa activada." : "Empresa desactivada: sus usuarios ya no pueden entrar en ella.");
}
