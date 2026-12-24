import "server-only";
import { createClient } from "@/lib/supabase/server";

export type TaskPriority = "low" | "medium" | "high" | "urgent";
export type TaskStatus = "pending" | "in_progress" | "done" | "cancelled";

export type TaskRow = {
  id: string;
  title: string;
  description: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  starts_at: string | null;
  due_at: string | null;
  all_day: boolean;
  created_by: string;
  assignee_employee_id: string;
  completed_at: string | null;
  location: { label: string } | null;
};

const TASK_SELECT =
  "id, title, description, priority, status, starts_at, due_at, all_day, created_by, assignee_employee_id, completed_at, location:work_locations!tasks_location_id_company_id_fkey(label)";

/** Tareas con fecha en [from, to) de uno o varios trabajadores. */
export async function getTasksInRange(employeeIds: string[], from: Date, to: Date) {
  if (employeeIds.length === 0) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tasks")
    .select(TASK_SELECT)
    .in("assignee_employee_id", employeeIds)
    .gte("due_at", from.toISOString())
    .lt("due_at", to.toISOString())
    .order("due_at", { ascending: true })
    .returns<TaskRow[]>();
  if (error) throw new Error("No se pudieron cargar las tareas");
  return data;
}

/** Pendientes sin fecha y atrasadas (antes de `before`). */
export async function getOpenBacklog(employeeIds: string[], before: Date) {
  if (employeeIds.length === 0) return { undated: [] as TaskRow[], overdue: [] as TaskRow[] };
  const supabase = await createClient();
  const [undated, overdue] = await Promise.all([
    supabase
      .from("tasks")
      .select(TASK_SELECT)
      .in("assignee_employee_id", employeeIds)
      .is("due_at", null)
      .in("status", ["pending", "in_progress"])
      .order("created_at", { ascending: false })
      .limit(50)
      .returns<TaskRow[]>(),
    supabase
      .from("tasks")
      .select(TASK_SELECT)
      .in("assignee_employee_id", employeeIds)
      .lt("due_at", before.toISOString())
      .in("status", ["pending", "in_progress"])
      .order("due_at", { ascending: true })
      .limit(50)
      .returns<TaskRow[]>(),
  ]);
  if (undated.error || overdue.error) throw new Error("No se pudieron cargar las tareas");
  return { undated: undated.data, overdue: overdue.data };
}

export const PRIORITY_LABEL: Record<TaskPriority, string> = {
  low: "Baja",
  medium: "Media",
  high: "Alta",
  urgent: "Urgente",
};

export const STATUS_LABEL: Record<TaskStatus, string> = {
  pending: "Pendiente",
  in_progress: "En curso",
  done: "Hecha",
  cancelled: "Cancelada",
};

/** Tareas del equipo visible (RLS) en la empresa, con fecha en [from, to). */
export async function getCompanyTasksInRange(companyId: string, from: Date, to: Date, employeeId?: string) {
  const supabase = await createClient();
  let q = supabase
    .from("tasks")
    .select(TASK_SELECT)
    .eq("company_id", companyId)
    .gte("due_at", from.toISOString())
    .lt("due_at", to.toISOString())
    .order("due_at", { ascending: true })
    .limit(1000);
  if (employeeId) q = q.eq("assignee_employee_id", employeeId);
  const { data, error } = await q.returns<TaskRow[]>();
  if (error) throw new Error("No se pudieron cargar las tareas");
  return data;
}

export async function getCompanyOpenTasks(companyId: string, employeeId?: string) {
  const supabase = await createClient();
  let q = supabase
    .from("tasks")
    .select(TASK_SELECT)
    .eq("company_id", companyId)
    .in("status", ["pending", "in_progress"])
    .order("due_at", { ascending: true, nullsFirst: false })
    .limit(300);
  if (employeeId) q = q.eq("assignee_employee_id", employeeId);
  const { data, error } = await q.returns<TaskRow[]>();
  if (error) throw new Error("No se pudieron cargar las tareas");
  return data;
}
