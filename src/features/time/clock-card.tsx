"use client";

import { Coffee, Loader2, LogIn, LogOut, MapPin, Play, UtensilsCrossed, WifiOff } from "lucide-react";
import Link from "next/link";
import { useActionState, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { FormMessage } from "@/components/ui/form";
import { Badge, Card, buttonClass } from "@/components/ui/primitives";
import { useOnline } from "@/hooks/use-online";
import { idle, type ActionResult } from "@/lib/action-result";
import { formatClock, formatDuration, formatTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { clockIn, clockOut, endBreak, startBreak } from "./actions";

export type ClockState = {
  tz: string;
  serverNow: number;
  open: {
    id: string;
    startedAt: string;
    closedBreakSeconds: number;
    openBreak: { startedAt: string; kind: "break" | "meal" | "other" } | null;
    startLocation: string | null;
  } | null;
  todayClosedSeconds: number;
  todayClosedSessions: number;
  lastOut: string | null;
  locations: { id: string; label: string }[];
};

function subscribeSecond(cb: () => void) {
  const id = setInterval(cb, 1000);
  return () => clearInterval(id);
}

function useNowSeconds(serverNow: number) {
  return useSyncExternalStore(
    subscribeSecond,
    () => Math.floor(Date.now() / 1000),
    () => Math.floor(serverNow / 1000),
  );
}

const BREAK_LABEL = { break: "Pausa", meal: "Comida", other: "Pausa" } as const;

export function ClockCard({ state }: { state: ClockState }) {
  const online = useOnline();
  const nowS = useNowSeconds(state.serverNow);
  const nowMs = nowS * 1000;
  const { open, tz } = state;

  const openBreakSeconds = open?.openBreak ? Math.max(0, (nowMs - Date.parse(open.openBreak.startedAt)) / 1000) : 0;
  const openWorked = open
    ? Math.max(0, (nowMs - Date.parse(open.startedAt)) / 1000 - open.closedBreakSeconds - openBreakSeconds)
    : 0;
  const workedToday = state.todayClosedSeconds + openWorked;

  const status = !open ? (state.todayClosedSessions > 0 ? "done" : "idle") : open.openBreak ? "break" : "working";
  const statusBadge = {
    idle: <Badge>Sin iniciar</Badge>,
    working: (
      <Badge tone="success">
        <span className="size-1.5 animate-pulse rounded-full bg-success" aria-hidden /> Trabajando
      </Badge>
    ),
    break: <Badge tone="warning">En {BREAK_LABEL[open?.openBreak?.kind ?? "break"].toLowerCase()}</Badge>,
    done: <Badge tone="primary">Jornada finalizada</Badge>,
  }[status];

  return (
    <Card className="p-0">
      <div className="flex items-center justify-between gap-3 px-5 pt-5">
        <h2 className="text-[15px] font-semibold">Mi jornada</h2>
        {statusBadge}
      </div>

      <div className="px-5 pb-1 pt-4 text-center">
        <p className="text-xs font-medium uppercase tracking-[0.14em] text-muted">
          {status === "break" ? "Tiempo en pausa" : "Trabajado hoy"}
        </p>
        <p className="mt-1 text-[44px] font-bold leading-none tabular-nums tracking-tight" aria-live="off">
          {formatClock(status === "break" ? openBreakSeconds : workedToday)}
        </p>
        <p className="mt-2 min-h-5 text-sm text-muted">
          {open ? (
            <>
              Entrada a las <strong className="font-semibold text-foreground">{formatTime(open.startedAt, tz)}</strong>
              {open.startLocation ? <> · {open.startLocation}</> : null}
              {status === "break" ? <> · Trabajado {formatDuration(workedToday)}</> : null}
            </>
          ) : state.lastOut ? (
            <>Última salida a las {formatTime(state.lastOut, tz)}</>
          ) : (
            "Aún no has iniciado la jornada"
          )}
        </p>
      </div>

      <div className="space-y-3 p-5">
        {!online ? (
          <div role="alert" className="flex items-start gap-2 rounded-[var(--radius-control)] bg-warning-soft px-3.5 py-3 text-sm text-warning">
            <WifiOff className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>Sin conexión. Los fichajes necesitan conexión para guardarse: no se registrará nada hasta que vuelva.</span>
          </div>
        ) : null}

        {!open ? (
          <ClockInForm key={`in-${state.todayClosedSessions}`} locations={state.locations} disabled={!online} again={status === "done"} />
        ) : (
          <OpenSessionControls key={`${open.id}-${open.openBreak?.startedAt ?? "none"}`} open={open} locations={state.locations} disabled={!online} />
        )}
      </div>
    </Card>
  );
}

/* --------------------------------------------------------------------------- */

function PendingButton({
  children,
  pendingLabel,
  className,
  variant = "primary",
  disabled,
}: {
  children: ReactNode;
  pendingLabel: string;
  className?: string;
  variant?: "primary" | "secondary" | "danger";
  disabled?: boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={disabled || pending}
      aria-busy={pending}
      className={buttonClass(variant, "lg", cn("w-full", className))}
    >
      {pending ? <Loader2 className="size-5 animate-spin" aria-hidden /> : null}
      {pending ? pendingLabel : children}
    </button>
  );
}

function PendingNote() {
  const { pending } = useFormStatus();
  if (!pending) return null;
  return (
    <p role="status" className="text-center text-xs text-muted">
      Esperando confirmación del servidor. No cierres la aplicación.
    </p>
  );
}

/** Asigna un identificador a la petición la primera vez que se envía (idempotencia ante reintentos). */
function assignRequestId(e: FormEvent<HTMLFormElement>) {
  const input = e.currentTarget.elements.namedItem("requestId");
  if (input instanceof HTMLInputElement && !input.value) input.value = crypto.randomUUID();
}

function LocationSelect({ locations, name = "locationId" }: { locations: ClockState["locations"]; name?: string }) {
  if (locations.length === 0) {
    return (
      <p className="flex items-center justify-center gap-1.5 text-xs text-muted">
        <MapPin className="size-3.5" aria-hidden />
        Sin ubicación.{" "}
        <Link href="/app/ubicaciones" className="font-medium text-primary hover:underline">
          Añadir una
        </Link>
      </p>
    );
  }
  return (
    <label className="flex items-center gap-2 text-sm">
      <MapPin className="size-4 shrink-0 text-muted" aria-hidden />
      <span className="sr-only">Ubicación (opcional)</span>
      <select
        name={name}
        defaultValue=""
        className="h-10 min-w-0 flex-1 rounded-[var(--radius-control)] border bg-surface px-3 text-sm focus:border-primary focus:outline-none focus:ring-4 focus:ring-ring"
      >
        <option value="">Sin ubicación</option>
        {locations.map((l) => (
          <option key={l.id} value={l.id}>
            {l.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function ClockInForm({ locations, disabled, again }: { locations: ClockState["locations"]; disabled: boolean; again: boolean }) {
  const [state, action] = useActionState(clockIn, idle);
  return (
    <form action={action} onSubmit={assignRequestId} className="space-y-3">
      <input type="hidden" name="requestId" defaultValue="" />
      <LocationSelect locations={locations} />
      <PendingButton pendingLabel="Registrando entrada…" disabled={disabled}>
        <LogIn className="size-5" aria-hidden /> {again ? "Iniciar otra jornada" : "Iniciar jornada"}
      </PendingButton>
      <PendingNote />
      {state.message && !state.ok ? <FormMessage>{state.message}</FormMessage> : null}
    </form>
  );
}

function OpenSessionControls({
  open,
  locations,
  disabled,
}: {
  open: NonNullable<ClockState["open"]>;
  locations: ClockState["locations"];
  disabled: boolean;
}) {
  const [confirming, setConfirming] = useState(false);
  const [breakState, breakAction] = useActionState(open.openBreak ? endBreak : startBreak, idle);
  const [outState, outAction] = useActionState(clockOut, idle);
  const error = [breakState, outState].find((s: ActionResult) => s.message && !s.ok)?.message;

  return (
    <div className="space-y-3">
      {open.openBreak ? (
        <form action={breakAction}>
          <input type="hidden" name="sessionId" value={open.id} />
          <PendingButton pendingLabel="Guardando…" disabled={disabled}>
            <Play className="size-5" aria-hidden /> Reanudar trabajo
          </PendingButton>
          <PendingNote />
        </form>
      ) : (
        <form action={breakAction} onSubmit={assignRequestId} className="grid grid-cols-2 gap-3">
          <input type="hidden" name="sessionId" value={open.id} />
          <input type="hidden" name="requestId" defaultValue="" />
          <BreakButton kind="break" disabled={disabled} />
          <BreakButton kind="meal" disabled={disabled} />
          <div className="col-span-2">
            <PendingNote />
          </div>
        </form>
      )}

      {!confirming ? (
        <button
          type="button"
          disabled={disabled}
          onClick={() => setConfirming(true)}
          className={buttonClass("secondary", "lg", "w-full text-danger")}
        >
          <LogOut className="size-5" aria-hidden /> Finalizar jornada
        </button>
      ) : (
        <form action={outAction} className="space-y-3 rounded-2xl border border-danger/30 bg-danger-soft/50 p-3">
          <input type="hidden" name="sessionId" value={open.id} />
          <p className="text-center text-sm font-medium">
            ¿Finalizar la jornada ahora?{open.openBreak ? " La pausa en curso también se cerrará." : ""}
          </p>
          <LocationSelect locations={locations} />
          <div className="grid grid-cols-2 gap-3">
            <button type="button" onClick={() => setConfirming(false)} className={buttonClass("secondary", "md")}>
              Cancelar
            </button>
            <ConfirmOutButton disabled={disabled} />
          </div>
          <PendingNote />
        </form>
      )}

      {error ? <FormMessage>{error}</FormMessage> : null}
    </div>
  );
}

function BreakButton({ kind, disabled }: { kind: "break" | "meal"; disabled: boolean }) {
  const { pending, data } = useFormStatus();
  const mine = pending && data?.get("kind") === kind;
  const Icon = kind === "meal" ? UtensilsCrossed : Coffee;
  return (
    <button
      type="submit"
      name="kind"
      value={kind}
      disabled={disabled || pending}
      aria-busy={mine}
      className={buttonClass("secondary", "lg", "w-full")}
    >
      {mine ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <Icon className="size-5" aria-hidden />}
      {mine ? "Guardando…" : kind === "meal" ? "Comida" : "Pausa"}
    </button>
  );
}

function ConfirmOutButton({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={disabled || pending} aria-busy={pending} className={buttonClass("danger", "md")}>
      {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
      {pending ? "Registrando…" : "Sí, finalizar"}
    </button>
  );
}
