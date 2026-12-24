import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { CompanyRole } from "@/lib/auth/session";

export type TeamMember = {
  employeeId: string;
  userId: string;
  name: string;
  email: string;
  role: CompanyRole;
  status: "active" | "inactive";
  jobTitle: string | null;
  departmentId: string | null;
  departmentName: string | null;
  managerId: string | null;
};

type Row = {
  id: string;
  user_id: string;
  role: CompanyRole;
  status: "active" | "inactive";
  job_title: string | null;
  department_id: string | null;
  manager_id: string | null;
  department: { name: string } | null;
};

/** Personas que el usuario actual puede ver en la empresa (RLS: admin → todas, responsable → su equipo). */
export const getTeam = cache(async (companyId: string): Promise<TeamMember[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("employees")
    .select("id, user_id, role, status, job_title, department_id, manager_id, department:departments!employees_department_id_company_id_fkey(name)")
    .eq("company_id", companyId)
    .returns<Row[]>();
  if (error) throw new Error("No se pudo cargar el equipo");
  const ids = data.map((e) => e.user_id);
  const { data: profiles } = ids.length
    ? await supabase.from("profiles").select("id, full_name, email").in("id", ids)
    : { data: [] as { id: string; full_name: string; email: string | null }[] };
  const byId = new Map((profiles ?? []).map((p) => [p.id, p]));
  return data
    .map((e) => {
      const p = byId.get(e.user_id);
      return {
        employeeId: e.id,
        userId: e.user_id,
        name: p?.full_name || p?.email || "Sin nombre",
        email: p?.email ?? "",
        role: e.role,
        status: e.status,
        jobTitle: e.job_title,
        departmentId: e.department_id,
        departmentName: e.department?.name ?? null,
        managerId: e.manager_id,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "es"));
});

export async function getDepartments(companyId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("departments")
    .select("id, name, manager_employee_id")
    .eq("company_id", companyId)
    .order("name");
  if (error) throw new Error("No se pudieron cargar los departamentos");
  return data;
}
