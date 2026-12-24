import { formatDayShort, formatDuration } from "@/lib/time";
import { cn } from "@/lib/utils";
import type { DaySummary } from "./queries";

/**
 * Horas efectivas por día: una sola serie (magnitud), barras finas en el color
 * de acción, con el valor escrito al lado (la lista hace de tabla accesible).
 */
export function DayBars({ days, todayKey, compact = false }: { days: DaySummary[]; todayKey: string; compact?: boolean }) {
  const max = Math.max(8 * 3600, ...days.map((d) => d.effective));
  return (
    <ul className={cn("space-y-1", compact && "space-y-0.5")} aria-label="Horas trabajadas por día">
      {days.map((d) => {
        const pct = d.effective > 0 ? Math.max(2, (d.effective / max) * 100) : 0;
        const label = `${formatDayShort(d.key)}: ${d.sessions ? formatDuration(d.effective) : "sin registros"}`;
        return (
          <li
            key={d.key}
            title={label}
            className={cn(
              "group grid grid-cols-[3.5rem_1fr_5.5rem] items-center gap-3 rounded-lg px-1.5 py-1 text-sm hover:bg-surface-muted",
              d.key > todayKey && "opacity-50",
            )}
          >
            <span className={cn("tabular-nums text-muted", d.key === todayKey && "font-semibold text-foreground")}>
              {formatDayShort(d.key)}
            </span>
            <span className="relative h-2.5 rounded-full bg-surface-muted" aria-hidden>
              {pct > 0 ? (
                <span
                  className={cn("absolute inset-y-0 left-0 rounded-[4px]", d.open ? "bg-success" : "bg-primary")}
                  style={{ width: `${pct}%` }}
                />
              ) : null}
            </span>
            <span className="text-right tabular-nums">
              {d.sessions ? formatDuration(d.effective) : <span className="text-muted">—</span>}
              <span className="sr-only">{d.open ? " (en curso)" : ""}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
