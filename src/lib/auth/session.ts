import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export const ACTIVE_COMPANY_COOKIE = "w360_company";

export type CompanyRole = "admin" | "manager" | "worker";

export type Membership = {
  employeeId: string | null; // null: superadmin sin ficha en esa empresa
  companyId: string;
  companyName: string;
  timezone: string;
  role: CompanyRole;
};

export type SessionContext = {
  userId: string;
  email: string;
  fullName: string;
  onboardingCompleted: boolean;
  isSuperadmin: boolean;
  memberships: Membership[];
  active: Membership | null;
};

type EmployeeRow = {
  id: string;
  role: CompanyRole;
  company: { id: string; name: string; status: string; timezone: string } | null;
};

/**
 * Data Access Layer: lee la sesión una vez por petición y devuelve solo lo necesario.
 * La autorización real la aplica RLS; esto decide navegación y contexto de empresa.
 */
export const getSessionContext = cache(async (): Promise<SessionContext | null> => {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (!userId) return null;

  const [profileRes, employeesRes, adminRes] = await Promise.all([
    supabase.from("profiles").select("full_name, email, onboarding_completed_at").eq("id", userId).maybeSingle(),
    supabase
      .from("employees")
      .select("id, role, company:companies(id, name, status, timezone)")
      .eq("user_id", userId)
      .eq("status", "active")
      .returns<EmployeeRow[]>(),
    supabase.from("platform_admins").select("user_id").eq("user_id", userId).maybeSingle(),
  ]);

  const isSuperadmin = Boolean(adminRes.data);
  const memberships: Membership[] = (employeesRes.data ?? [])
    .filter((e) => e.company && e.company.status === "active")
    .map((e) => ({ employeeId: e.id, companyId: e.company!.id, companyName: e.company!.name, timezone: e.company!.timezone, role: e.role }));

  if (isSuperadmin) {
    const { data: companies } = await supabase.from("companies").select("id, name, timezone").order("name");
    for (const c of companies ?? []) {
      if (!memberships.some((m) => m.companyId === c.id)) {
        memberships.push({ employeeId: null, companyId: c.id, companyName: c.name, timezone: c.timezone, role: "admin" });
      }
    }
  }
  memberships.sort((a, b) => a.companyName.localeCompare(b.companyName, "es"));

  const preferred = (await cookies()).get(ACTIVE_COMPANY_COOKIE)?.value;
  const active = memberships.find((m) => m.companyId === preferred) ?? memberships[0] ?? null;

  return {
    userId,
    email: profileRes.data?.email ?? String(claimsData?.claims?.email ?? ""),
    fullName: profileRes.data?.full_name ?? "",
    onboardingCompleted: Boolean(profileRes.data?.onboarding_completed_at),
    isSuperadmin,
    memberships,
    active,
  };
});

export async function requireSession(): Promise<SessionContext> {
  const ctx = await getSessionContext();
  if (!ctx) redirect("/login");
  return ctx;
}

/** Ruta de inicio según el rol en la empresa activa. */
export function homePathFor(ctx: SessionContext): string {
  if (!ctx.active) return "/sin-empresa";
  return ctx.active.role === "worker" ? "/app" : "/admin";
}

export function canUseAdmin(m: Membership | null): boolean {
  return m?.role === "admin" || m?.role === "manager";
}

export function firstName(fullName: string, email: string): string {
  return fullName.trim().split(/\s+/)[0] || email.split("@")[0];
}
