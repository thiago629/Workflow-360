import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";

/** Pestañas de vista + navegación anterior/siguiente mediante enlaces (sin JS). */
export function PeriodNav({
  views,
  current,
  title,
  prevHref,
  nextHref,
  todayHref,
}: {
  views: { key: string; label: string; href: string }[];
  current: string;
  title: string;
  prevHref: string;
  nextHref: string | null;
  todayHref: string | null;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div role="tablist" aria-label="Vista" className="inline-flex rounded-xl border bg-surface-muted p-1">
        {views.map((v) => (
          <Link
            key={v.key}
            role="tab"
            aria-selected={v.key === current}
            href={v.href}
            className={cn(
              "rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
              v.key === current ? "bg-surface text-foreground shadow-sm" : "text-muted hover:text-foreground",
            )}
          >
            {v.label}
          </Link>
        ))}
      </div>
      <div className="ml-auto flex items-center gap-1">
        <Link href={prevHref} aria-label="Periodo anterior" className="grid size-9 place-items-center rounded-xl border hover:bg-surface-muted">
          <ChevronLeft className="size-4" aria-hidden />
        </Link>
        <span className="min-w-36 px-2 text-center text-sm font-semibold">{title}</span>
        {nextHref ? (
          <Link href={nextHref} aria-label="Periodo siguiente" className="grid size-9 place-items-center rounded-xl border hover:bg-surface-muted">
            <ChevronRight className="size-4" aria-hidden />
          </Link>
        ) : (
          <span className="grid size-9 place-items-center rounded-xl border opacity-40" aria-hidden>
            <ChevronRight className="size-4" />
          </span>
        )}
        {todayHref ? (
          <Link href={todayHref} className="ml-1 rounded-xl border px-3 py-1.5 text-sm font-medium hover:bg-surface-muted">
            Hoy
          </Link>
        ) : null}
      </div>
    </div>
  );
}

export function StatTile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-2xl border bg-surface-muted/50 px-4 py-3">
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className="mt-0.5 text-xl font-bold tabular-nums tracking-tight">{value}</p>
      {hint ? <p className="text-xs text-muted">{hint}</p> : null}
    </div>
  );
}
