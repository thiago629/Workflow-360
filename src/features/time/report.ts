import "server-only";
import { dateKey, formatTime } from "@/lib/time";
import { sessionTotals, type SessionRow } from "./queries";

/** Evita que una hoja de cálculo interprete un texto como fórmula (inyección CSV). */
export function csvCell(value: string | number): string {
  let s = String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: (string | number)[][]): string {
  // BOM + separador «;» para que Excel en español lo abra bien.
  return "\uFEFF" + rows.map((r) => r.map(csvCell).join(";")).join("\r\n") + "\r\n";
}

const hours = (seconds: number) => (seconds / 3600).toFixed(2).replace(".", ",");

export function sessionsCsv(
  sessions: SessionRow[],
  people: Map<string, { name: string; email: string }>,
  tz: string,
  nowMs: number,
  revisedIds: Set<string>,
): string {
  const header = ["Persona", "Correo", "Fecha", "Entrada", "Salida", "Pausas (h)", "Horas efectivas", "Lugar de entrada", "Origen", "Modificada"];
  const rows = [...sessions]
    .sort((a, b) => a.started_at.localeCompare(b.started_at))
    .map((s) => {
      const t = sessionTotals(s, nowMs);
      const p = people.get(s.employee_id);
      return [
        p?.name ?? "",
        p?.email ?? "",
        dateKey(s.started_at, tz),
        formatTime(s.started_at, tz),
        s.ended_at ? formatTime(s.ended_at, tz) : "en curso",
        hours(t.breaks),
        hours(t.effective),
        s.start_location?.label ?? "",
        s.source === "correction" ? "Corrección aprobada" : "Fichaje",
        revisedIds.has(s.id) ? "Sí" : "No",
      ];
    });
  return toCsv([header, ...rows]);
}

export function csvResponse(csv: string, filename: string): Response {
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename.replace(/[^\w.-]/g, "_")}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
