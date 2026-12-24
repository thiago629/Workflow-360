"use client";

import { Building2 } from "lucide-react";
import { usePathname } from "next/navigation";
import { useId, useRef } from "react";
import { switchCompany } from "@/features/auth/actions";
import { cn } from "@/lib/utils";

type Option = { companyId: string; companyName: string; roleLabel: string };

/** Selector de empresa: cambia el contexto sin cerrar sesión (validado en servidor). */
export function CompanySwitcher({
  options,
  activeId,
  tone = "light",
}: {
  options: Option[];
  activeId: string;
  tone?: "light" | "navy";
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const selectId = useId();
  const pathname = usePathname();
  const active = options.find((o) => o.companyId === activeId);

  if (options.length <= 1) {
    return (
      <div className={cn("flex items-center gap-2.5 rounded-xl px-3 py-2.5", tone === "navy" ? "bg-white/5" : "bg-surface-muted")}>
        <Building2 className={cn("size-4 shrink-0", tone === "navy" ? "text-white/60" : "text-muted")} aria-hidden />
        <div className="min-w-0">
          <p className={cn("truncate text-sm font-semibold", tone === "navy" ? "text-white" : "")}>{active?.companyName}</p>
          <p className={cn("text-[11px]", tone === "navy" ? "text-white/50" : "text-muted")}>{active?.roleLabel}</p>
        </div>
      </div>
    );
  }

  return (
    <form key={activeId} ref={formRef} action={switchCompany}>
      <input type="hidden" name="returnTo" value={pathname} />
      <label className="sr-only" htmlFor={selectId}>
        Empresa activa
      </label>
      <div className="relative">
        <Building2
          className={cn("pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2", tone === "navy" ? "text-white/60" : "text-muted")}
          aria-hidden
        />
        <select
          id={selectId}
          name="companyId"
          defaultValue={activeId}
          onChange={() => formRef.current?.requestSubmit()}
          className={cn(
            "h-11 w-full cursor-pointer appearance-none truncate rounded-xl pl-9 pr-8 text-sm font-semibold focus:outline-none focus:ring-4 focus:ring-ring",
            tone === "navy" ? "border border-white/10 bg-white/5 text-white" : "border bg-surface",
          )}
        >
          {options.map((o) => (
            <option key={o.companyId} value={o.companyId} className="text-foreground">
              {o.companyName} · {o.roleLabel}
            </option>
          ))}
        </select>
        <span
          aria-hidden
          className={cn("pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs", tone === "navy" ? "text-white/60" : "text-muted")}
        >
          ▾
        </span>
      </div>
    </form>
  );
}

