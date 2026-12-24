import { isUuid } from "@/lib/action-result";
import { getSessionContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { ALLOWED_TYPES } from "@/features/documents/constants";

/** Descarga: comprueba acceso con RLS y redirige a un enlace firmado que caduca en 60 s. */
export async function GET(_req: Request, ctx: RouteContext<"/documentos/[id]">) {
  const { id } = await ctx.params;
  const session = await getSessionContext();
  if (!session) return new Response("No autorizado", { status: 401 });
  if (!isUuid(id)) return new Response("No encontrado", { status: 404 });
  const supabase = await createClient();
  const { data: doc } = await supabase.from("documents").select("title, storage_path, mime_type").eq("id", id).maybeSingle();
  if (!doc) return new Response("No encontrado", { status: 404 });
  const filename = `${doc.title.replace(/[^\p{L}\p{N} _-]/gu, "").trim() || "documento"}.${ALLOWED_TYPES[doc.mime_type]?.ext ?? "bin"}`;
  const { data, error } = await supabase.storage.from("documents").createSignedUrl(doc.storage_path, 60, { download: filename });
  if (error || !data) return new Response("No se pudo generar el enlace", { status: 500 });
  return new Response(null, { status: 303, headers: { Location: data.signedUrl, "Cache-Control": "no-store" } });
}
