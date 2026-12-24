import "server-only";
import { headers } from "next/headers";

/**
 * URL pública de la app para enlaces en correos. En producción debe venir de
 * NEXT_PUBLIC_APP_URL (no se confía en la cabecera Host, que puede manipularse).
 */
export async function getAppUrl(): Promise<string> {
  const configured = process.env.NEXT_PUBLIC_APP_URL;
  if (configured) return configured.replace(/\/+$/, "");
  if (process.env.NODE_ENV === "production") {
    throw new Error("Falta NEXT_PUBLIC_APP_URL en producción.");
  }
  const h = await headers();
  return `http://${h.get("host") ?? "localhost:3000"}`;
}
