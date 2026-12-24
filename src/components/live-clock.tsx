"use client";

import { useSyncExternalStore } from "react";

function subscribe(cb: () => void) {
  const id = setInterval(cb, 1000 * 15);
  return () => clearInterval(id);
}

/** Fecha y hora actuales en la zona horaria de la empresa (se actualiza sola). */
export function LiveClock({ timeZone = "Europe/Madrid" }: { timeZone?: string }) {
  const now = useSyncExternalStore(
    subscribe,
    () => Math.floor(Date.now() / 15000),
    () => null,
  );
  if (now === null) return <span className="inline-block h-5 w-56 animate-pulse rounded bg-surface-muted" />;
  const d = new Date(now * 15000);
  const raw = d.toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long", timeZone });
  const date = raw.charAt(0).toUpperCase() + raw.slice(1);
  const time = d.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit", timeZone });
  return (
    <span>
      <span>{date}</span> · <time className="tabular-nums">{time}</time>
    </span>
  );
}
