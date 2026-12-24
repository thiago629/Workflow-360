"use server";

import { revalidatePath } from "next/cache";
import { dbErrorMessage, failure, isUuid, success, type ActionResult } from "@/lib/action-result";
import { getSessionContext } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { FormState } from "@/lib/validation";
import { ALLOWED_TYPES, DOCUMENT_CATEGORIES, MAX_DOCUMENT_BYTES, matchesSignature } from "./constants";

function refresh() {
  revalidatePath("/admin/documentos");
  revalidatePath("/app", "layout");
}

export async function uploadDocument(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await getSessionContext();
  if (!ctx?.active || ctx.active.role === "worker") return { ok: false, message: "No tienes permiso para subir documentos." };
  const title = String(formData.get("title") ?? "").trim();
  const category = String(formData.get("category") ?? "other");
  const employee = String(formData.get("employee") ?? "");
  const file = formData.get("file");
  const values = { title, category, employee };
  const fe: Record<string, string> = {};
  if (title.length < 2 || title.length > 160) fe.title = "Entre 2 y 160 caracteres";
  if (!(category in DOCUMENT_CATEGORIES)) fe.category = "Categoría no válida";
  if (employee && !isUuid(employee)) fe.employee = "Persona no válida";
  if (!(file instanceof File) || file.size === 0) fe.file = "Elige un archivo";
  else if (file.size > MAX_DOCUMENT_BYTES) fe.file = "Máximo 4 MB";
  else if (!ALLOWED_TYPES[file.type]) fe.file = "Formato no permitido (PDF, JPG, PNG, Word o Excel)";
  if (Object.keys(fe).length) return { ok: false, fieldErrors: fe, values };

  const f = file as File;
  const bytes = new Uint8Array(await f.arrayBuffer());
  if (!matchesSignature(f.type, bytes)) return { ok: false, fieldErrors: { file: "El contenido no coincide con el tipo de archivo" }, values };

  const id = crypto.randomUUID();
  const path = `${ctx.active.companyId}/${id}/documento.${ALLOWED_TYPES[f.type].ext}`;
  const supabase = await createClient();

  // 1) La fila: RLS decide si puede subirlo para esa persona o para toda la empresa.
  const { error: rowError } = await supabase.from("documents").insert({
    id,
    company_id: ctx.active.companyId,
    employee_id: employee || null,
    title,
    category,
    storage_path: path,
    mime_type: f.type,
    size_bytes: f.size,
    uploaded_by: ctx.userId,
  });
  if (rowError) return { ok: false, message: dbErrorMessage(rowError, "No se pudo registrar el documento."), values };

  // 2) El archivo, en el bucket privado (políticas de Storage).
  const { error: upError } = await supabase.storage.from("documents").upload(path, bytes, { contentType: f.type, upsert: false });
  if (upError) {
    // Deshace la fila que acabamos de crear para no dejar documentos sin archivo.
    await createAdminClient().from("documents").delete().eq("id", id);
    return { ok: false, message: "No se pudo guardar el archivo. Inténtalo de nuevo.", values };
  }
  refresh();
  return { ok: true, at: Date.now(), message: `«${title}» subido. La persona destinataria recibirá un aviso.` };
}

export async function deleteDocument(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await getSessionContext();
  if (!ctx?.active || (ctx.active.role !== "admin" && !ctx.isSuperadmin)) return failure("Solo un administrador puede borrar documentos.");
  const id = formData.get("id");
  if (!isUuid(id)) return failure("Documento no válido.");
  const supabase = await createClient();
  const { data: doc } = await supabase.from("documents").select("storage_path").eq("id", id).maybeSingle();
  if (!doc) return failure("No se encontró el documento.");
  const { error: stError } = await supabase.storage.from("documents").remove([doc.storage_path]);
  if (stError) return failure("No se pudo borrar el archivo.");
  const { error } = await supabase.from("documents").delete().eq("id", id);
  if (error) return failure(dbErrorMessage(error, "No se pudo borrar."));
  refresh();
  return success("Documento borrado.");
}
