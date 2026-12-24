import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { DocumentCategory } from "./constants";

export type DocumentRow = {
  id: string;
  employee_id: string | null;
  title: string;
  category: DocumentCategory;
  mime_type: string;
  size_bytes: number;
  uploaded_by: string;
  created_at: string;
};

/** Documentos visibles para el usuario (RLS). */
export async function getDocuments(companyId: string, opts: { employeeId?: string; onlyMine?: string } = {}) {
  const supabase = await createClient();
  let q = supabase
    .from("documents")
    .select("id, employee_id, title, category, mime_type, size_bytes, uploaded_by, created_at")
    .eq("company_id", companyId)
    .order("created_at", { ascending: false })
    .limit(300);
  if (opts.employeeId) q = q.eq("employee_id", opts.employeeId);
  if (opts.onlyMine) q = q.or(`employee_id.is.null,employee_id.eq.${opts.onlyMine}`);
  const { data, error } = await q.returns<DocumentRow[]>();
  if (error) throw new Error("No se pudieron cargar los documentos");
  return data;
}
