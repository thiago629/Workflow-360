"use server";

import { revalidatePath } from "next/cache";
import { dbErrorMessage, failure, isUuid, success, type ActionResult } from "@/lib/action-result";
import { getSessionContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

/** Aprobar o rechazar una corrección. La base de datos aplica el cambio, deja historial, auditoría y aviso. */
export async function reviewCorrection(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await getSessionContext();
  if (!ctx?.active) return failure("Tu sesión ha caducado.");
  const id = formData.get("id");
  const decision = formData.get("decision");
  const comment = String(formData.get("comment") ?? "").trim();
  if (!isUuid(id) || (decision !== "approve" && decision !== "reject")) return failure("Datos no válidos.");
  if (decision === "reject" && comment.length < 3) return failure("Explica el motivo del rechazo.");
  if (comment.length > 2000) return failure("El comentario no puede superar 2000 caracteres.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("review_correction", {
    p_request_id: id,
    p_approve: decision === "approve",
    p_comment: comment || null,
  });
  if (error) return failure(dbErrorMessage(error, "No se pudo resolver la solicitud."));
  revalidatePath("/admin", "layout");
  revalidatePath("/app", "layout");
  return success(decision === "approve" ? "Corrección aprobada y aplicada." : "Solicitud rechazada.");
}
