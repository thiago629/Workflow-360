import { timingSafeEqual } from "node:crypto";
import { dispatchPendingPush } from "@/features/push/dispatch";

function authorized(header: string | null): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 32 || !header) return false;
  const a = Buffer.from(header);
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Lo llaman pg_cron (vía pg_net) o Vercel Cron. Requiere "Authorization: Bearer CRON_SECRET". */
export async function GET(request: Request) {
  if (!authorized(request.headers.get("authorization"))) return new Response("No autorizado", { status: 401 });
  try {
    const result = await dispatchPendingPush();
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "dispatch_failed" }, { status: 500 });
  }
}
