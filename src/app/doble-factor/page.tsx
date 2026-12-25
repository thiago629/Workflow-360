import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft, ShieldAlert, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { PageSkeleton } from "@/components/ui/page-header";
import { Card, CardHeader } from "@/components/ui/primitives";
import { EnrollTotp, RecoveryCodes, RemoveFactorButton } from "@/features/mfa/mfa-ui";
import { homePathFor, requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Doble factor" };

export default function MfaPage(props: PageProps<"/doble-factor">) {
  return (
    <main className="mx-auto w-full max-w-xl space-y-6 px-4 py-8 pt-safe">
      <div><Logo /></div>
      <Suspense fallback={<PageSkeleton />}>
        <Mfa searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}

async function Mfa({ searchParams }: { searchParams: PageProps<"/doble-factor">["searchParams"] }) {
  const ctx = await requireSession();
  const { obligatorio, recuperado } = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.auth.mfa.listFactors();
  const factors = (data?.totp ?? []).filter((f) => f.status === "verified");
  const home = homePathFor(ctx);
  const { data: codes } = factors.length
    ? await supabase.from("mfa_recovery_codes").select("id, used_at")
    : { data: [] as { id: string; used_at: string | null }[] };
  const remaining = (codes ?? []).filter((c) => !c.used_at).length;

  return (
    <>
      <Link href={home} className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Volver
      </Link>
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Verificación en dos pasos</h1>
        <p className="mt-1 text-sm text-muted">
          Además de tu contraseña, te pediremos un código de tu móvil al entrar. Si alguien consigue tu contraseña, no podrá acceder.
        </p>
      </div>
      {recuperado && !factors.length ? (
        <div role="status" className="rounded-2xl bg-success-soft p-4 text-sm text-success">
          Has entrado con un código de recuperación y se ha quitado el doble factor. Vuelve a activarlo con tu móvil.
        </div>
      ) : null}
      {obligatorio && !factors.length ? (
        <div role="alert" className="flex gap-3 rounded-2xl bg-warning-soft p-4 text-sm text-warning">
          <ShieldAlert className="size-5 shrink-0" aria-hidden />
          Tu empresa exige el doble factor para entrar en el panel de administración. Actívalo para continuar.
        </div>
      ) : null}
      <Card>
        {factors.length ? (
          <>
            <CardHeader title="Activado" description="Se te pedirá un código cada vez que inicies sesión." />
            <ul className="divide-y">
              {factors.map((f) => (
                <li key={f.id} className="flex items-center gap-3 py-3">
                  <ShieldCheck className="size-5 text-success" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{f.friendly_name || "App de autenticación"}</p>
                    <p className="text-xs text-muted">Añadido el {new Date(f.created_at).toLocaleDateString("es-ES", { timeZone: "Europe/Madrid" })}</p>
                  </div>
                  <RemoveFactorButton factorId={f.id} />
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <CardHeader title="Activar" />
            <EnrollTotp />
          </>
        )}
      </Card>
      {factors.length ? (
        <Card>
          <CardHeader title="Códigos de recuperación" />
          <RecoveryCodes remaining={remaining} generated={(codes ?? []).length > 0} />
        </Card>
      ) : null}
    </>
  );
}
