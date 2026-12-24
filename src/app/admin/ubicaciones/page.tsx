import type { Metadata } from "next";
import { Suspense } from "react";
import { ExternalLink, MapPin } from "lucide-react";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/ui/page-header";
import { PersonFilter } from "@/components/ui/person-filter";
import { Badge, Card } from "@/components/ui/primitives";
import { getTeam } from "@/features/team/queries";
import { getTeamLocations } from "@/features/time/queries";
import { isUuid } from "@/lib/action-result";
import { requireAdminArea } from "@/lib/auth/guards";
import { currentTimeMs, dateKey, formatWhen } from "@/lib/time";

export const metadata: Metadata = { title: "Ubicaciones" };

export default function AdminLocationsPage(props: PageProps<"/admin/ubicaciones">) {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Ubicaciones"
        description="Lugares que tu equipo ha registrado voluntariamente. No hay seguimiento en segundo plano."
      />
      <Suspense fallback={<PageSkeleton />}>
        <Locations searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

async function Locations({ searchParams }: { searchParams: PageProps<"/admin/ubicaciones">["searchParams"] }) {
  const ctx = await requireAdminArea();
  const params = await searchParams;
  const tz = ctx.active.timezone;
  const today = dateKey(new Date(currentTimeMs()), tz);
  const person = typeof params.persona === "string" && isUuid(params.persona) ? params.persona : undefined;
  const [team, locations] = await Promise.all([getTeam(ctx.active.companyId), getTeamLocations(ctx.active.companyId, person)]);
  const names = new Map(team.map((m) => [m.employeeId, m.name]));

  return (
    <>
      <Card>
        <PersonFilter action="/admin/ubicaciones" people={team.map((m) => ({ id: m.employeeId, name: m.name, inactive: m.status === "inactive" }))} value={person} />
      </Card>
      <Card className="p-0">
        {locations.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b bg-surface-muted text-left text-xs font-semibold uppercase tracking-wide text-muted">
                  <th scope="col" className="px-5 py-2.5">Lugar</th>
                  <th scope="col" className="px-3 py-2.5">Persona</th>
                  <th scope="col" className="px-3 py-2.5">Origen</th>
                  <th scope="col" className="px-3 py-2.5">Registrada</th>
                  <th scope="col" className="px-5 py-2.5"><span className="sr-only">Mapa</span></th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {locations.map((l) => (
                  <tr key={l.id} className="hover:bg-surface-muted/60">
                    <td className="px-5 py-3">
                      <p className="font-medium">{l.label}</p>
                      <p className="text-xs text-muted">{l.address ?? (l.latitude !== null ? `${l.latitude.toFixed(5)}, ${l.longitude?.toFixed(5)}` : "")}</p>
                    </td>
                    <td className="px-3 py-3">{names.get(l.employee_id) ?? "Persona"}</td>
                    <td className="px-3 py-3">
                      <Badge>{l.source === "device_gps" ? `Dispositivo${l.accuracy_m ? ` ±${Math.round(l.accuracy_m)} m` : ""}` : "Manual"}</Badge>
                    </td>
                    <td className="px-3 py-3 text-muted">{formatWhen(l.captured_at, today, tz)}</td>
                    <td className="px-5 py-3 text-right">
                      {l.latitude !== null && l.longitude !== null ? (
                        <a
                          href={`https://www.openstreetmap.org/?mlat=${l.latitude}&mlon=${l.longitude}#map=17/${l.latitude}/${l.longitude}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                        >
                          Mapa <ExternalLink className="size-3" aria-hidden />
                        </a>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState icon={<MapPin className="size-6" aria-hidden />} title="Sin ubicaciones" text="Cuando alguien del equipo guarde una ubicación aparecerá aquí." />
        )}
      </Card>
    </>
  );
}
