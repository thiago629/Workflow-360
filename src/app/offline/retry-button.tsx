"use client";

import { RefreshCw } from "lucide-react";
import { buttonClass } from "@/components/ui/primitives";

export function RetryButton() {
  return (
    <button type="button" onClick={() => window.location.reload()} className={buttonClass("primary", "lg")}>
      <RefreshCw className="size-4" aria-hidden /> Reintentar
    </button>
  );
}
