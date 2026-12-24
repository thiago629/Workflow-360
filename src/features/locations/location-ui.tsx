"use client";

import { Crosshair, ExternalLink, Loader2, MapPin, Trash2 } from "lucide-react";
import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { Field, FormMessage, SubmitButton, TextAreaField } from "@/components/ui/form";
import { Badge, buttonClass } from "@/components/ui/primitives";
import { idle } from "@/lib/action-result";
import type { FormState } from "@/lib/validation";
import { createLocation, deleteLocation } from "./actions";

type Gps = { lat: number; lng: number; accuracy: number } | null;

/**
 * Alta de ubicación. La posición del dispositivo se pide UNA vez, solo cuando la
 * persona pulsa el botón y tras marcar el consentimiento. Nunca en segundo plano.
 */
export function LocationForm() {
  const [state, action] = useActionState<FormState, FormData>(createLocation, {});
  const [consent, setConsent] = useState(false);
  const [gps, setGps] = useState<Gps>(null);
  const [gpsStatus, setGpsStatus] = useState<"idle" | "loading" | "error">("idle");
  const [gpsError, setGpsError] = useState<string | null>(null);
  const v = state.values ?? {};
  const fe = state.fieldErrors ?? {};

  function locate() {
    if (!("geolocation" in navigator)) {
      setGpsStatus("error");
      setGpsError("Este dispositivo no permite obtener la ubicación.");
      return;
    }
    setGpsStatus("loading");
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGps({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: Math.round(pos.coords.accuracy) });
        setGpsStatus("idle");
      },
      (err) => {
        setGpsStatus("error");
        setGpsError(
          err.code === err.PERMISSION_DENIED
            ? "Has denegado el permiso de ubicación. Puedes escribir la dirección a mano."
            : "No se pudo obtener la ubicación. Inténtalo de nuevo o escribe la dirección.",
        );
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  }

  return (
    <form action={action} key={state.at ?? "form"} className="space-y-4">
      <FormMessage ok={state.ok}>{state.message}</FormMessage>
      <Field label="Nombre" name="label" required maxLength={160} placeholder="Obra calle Mayor, Oficina central…" defaultValue={v.label} error={fe.label} />
      <Field label="Dirección" name="address" maxLength={500} defaultValue={v.address} error={fe.address} hint="Escríbela o usa tu ubicación actual." />

      <div className="space-y-3 rounded-2xl border bg-surface-muted/50 p-4">
        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            name="consent"
            checked={consent}
            onChange={(e) => {
              setConsent(e.target.checked);
              if (!e.target.checked) setGps(null);
            }}
            className="mt-0.5 size-4 accent-[var(--primary)]"
          />
          <span>
            Acepto que se guarde mi posición <strong>solo en este momento</strong> para esta ubicación. WORKFLOW 360 no
            sigue tu posición en segundo plano.
          </span>
        </label>
        {fe.consent ? <p className="text-xs font-medium text-danger">{fe.consent}</p> : null}
        <button type="button" onClick={locate} disabled={!consent || gpsStatus === "loading"} className={buttonClass("secondary", "md", "w-full sm:w-auto")}>
          {gpsStatus === "loading" ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Crosshair className="size-4" aria-hidden />}
          {gpsStatus === "loading" ? "Obteniendo ubicación…" : gps ? "Volver a obtener" : "Usar mi ubicación actual"}
        </button>
        {gps ? (
          <p role="status" className="text-sm text-success">
            Posición obtenida (precisión ±{gps.accuracy} m): {gps.lat.toFixed(5)}, {gps.lng.toFixed(5)}
          </p>
        ) : null}
        {gpsError ? <p role="alert" className="text-sm text-danger">{gpsError}</p> : null}
        {fe.latitude ? <p className="text-xs font-medium text-danger">{fe.latitude}</p> : null}
      </div>

      <input type="hidden" name="source" value={gps ? "device_gps" : "manual"} />
      <input type="hidden" name="latitude" value={gps ? String(gps.lat) : ""} />
      <input type="hidden" name="longitude" value={gps ? String(gps.lng) : ""} />
      <input type="hidden" name="accuracy" value={gps ? String(gps.accuracy) : ""} />

      <TextAreaField label="Notas (opcional)" name="notes" maxLength={2000} rows={2} defaultValue={v.notes} error={fe.notes} />
      <SubmitButton pendingLabel="Guardando…">Guardar ubicación</SubmitButton>
    </form>
  );
}

function DeleteSubmit() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="inline-flex items-center gap-1 text-xs font-medium text-danger hover:underline disabled:opacity-50">
      {pending ? <Loader2 className="size-3 animate-spin" aria-hidden /> : null} Sí, eliminar
    </button>
  );
}

export function LocationItem({
  loc,
}: {
  loc: { id: string; label: string; address: string | null; lat: number | null; lng: number | null; accuracy: number | null; source: string; notes: string | null; when: string };
}) {
  const [state, action] = useActionState(deleteLocation, idle);
  const [confirm, setConfirm] = useState(false);
  return (
    <li className="flex gap-3 py-3">
      <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
        <MapPin className="size-4" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-medium [overflow-wrap:anywhere]">{loc.label}</p>
        {loc.address ? <p className="text-sm text-muted [overflow-wrap:anywhere]">{loc.address}</p> : null}
        {loc.notes ? <p className="text-sm text-muted [overflow-wrap:anywhere]">{loc.notes}</p> : null}
        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
          <Badge>{loc.source === "device_gps" ? "Posición del dispositivo" : "Manual"}</Badge>
          <span>{loc.when}</span>
          {loc.lat !== null && loc.lng !== null ? (
            <a
              href={`https://www.openstreetmap.org/?mlat=${loc.lat}&mlon=${loc.lng}#map=17/${loc.lat}/${loc.lng}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
            >
              Ver en mapa <ExternalLink className="size-3" aria-hidden />
            </a>
          ) : null}
          {confirm ? (
            <form action={action} className="flex items-center gap-2">
              <input type="hidden" name="id" value={loc.id} />
              <DeleteSubmit />
              <button type="button" onClick={() => setConfirm(false)} className="font-medium hover:text-foreground">
                No
              </button>
            </form>
          ) : (
            <button type="button" onClick={() => setConfirm(true)} className="inline-flex items-center gap-1 font-medium hover:text-danger">
              <Trash2 className="size-3" aria-hidden /> Eliminar
            </button>
          )}
        </div>
        {state.message && !state.ok ? <p role="alert" className="mt-1 text-xs text-danger">{state.message}</p> : null}
      </div>
    </li>
  );
}
