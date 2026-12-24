import type { Metadata } from "next";
import { Suspense } from "react";
import { Card, CardHeader } from "@/components/ui/primitives";
import { LocationForm, LocationItem } from "@/features/locations/location-ui";
import { getMyLocations } from "@/features/time/queries";
import { requireWorkerArea } from "@/lib/auth/guards";
import { currentTimeMs, dateKey, formatWhen } from "@/lib/time";

export const metadata: Metadata = { title: "Ubicaciones" };

export default function UbicacionesPage() {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Ubicaciones</h1>
        <p className="text-sm text-muted">
          Lugares de trabajo que puedes asociar a tus fichajes y tareas. Solo se guardan cuando tú las añades.
        </p>
      </div>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-surface-muted" aria-busy="true" />}>
        <Ubicaciones />
      </Suspense>
    </div>
  );
}

async function Ubicaciones() {
  const ctx = await requireWorkerArea();
  const tz = ctx.active.timezone;
  const today = dateKey(new Date(currentTimeMs()), tz);
  const locations = await getMyLocations(ctx.active.employeeId);
  return (
    <>
      <Card>
        <CardHeader title="Añadir ubicación" />
        <LocationForm />
      </Card>
      <Card>
        <CardHeader
          title="Mis ubicaciones"
          description={locations.length ? `${locations.length} guardadas. Tu responsable puede verlas.` : "Aún no has guardado ninguna."}
        />
        {locations.length ? (
          <ul className="divide-y">
            {locations.map((l) => (
              <LocationItem
                key={l.id}
                loc={{
                  id: l.id,
                  label: l.label,
                  address: l.address,
                  lat: l.latitude,
                  lng: l.longitude,
                  accuracy: l.accuracy_m,
                  source: l.source,
                  notes: l.notes,
                  when: formatWhen(l.captured_at, today, tz),
                }}
              />
            ))}
          </ul>
        ) : null}
      </Card>
    </>
  );
}
