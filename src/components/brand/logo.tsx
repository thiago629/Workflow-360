import { cn } from "@/lib/utils";

/**
 * Símbolo de WORKFLOW 360: anillo de 360° abierto que se cierra en un punto de
 * acción (el ciclo completo de la jornada), sobre fondo azul marino.
 */
export function LogoMark({ className, title = "WORKFLOW 360" }: { className?: string; title?: string }) {
  return (
    <svg viewBox="0 0 48 48" role="img" aria-label={title} className={cn("size-9 shrink-0", className)}>
      <rect width="48" height="48" rx="12" fill="#101C32" />
      <path
        d="M24 11.5a12.5 12.5 0 1 1-11.74 8.2"
        fill="none"
        stroke="#2563EB"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <path d="M17.5 24.5l4.5 4.5 8.5-9" fill="none" stroke="#FFFFFF" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="13.6" cy="15.6" r="2.6" fill="#FFFFFF" />
    </svg>
  );
}

export function Logo({ className, inverted = false }: { className?: string; inverted?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark />
      <span className="flex flex-col whitespace-nowrap leading-none">
        <span className={cn("text-[15px] font-bold tracking-[0.08em]", inverted ? "text-white" : "text-foreground")}>
          WORKFLOW <span className="text-primary">360</span>
        </span>
        <span className={cn("mt-1 text-[9.5px] font-medium tracking-[0.18em]", inverted ? "text-white/60" : "text-muted")}>
          WORKFORCE MANAGEMENT
        </span>
      </span>
    </span>
  );
}
