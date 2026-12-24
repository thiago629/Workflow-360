import { redirect } from "next/navigation";
import { Suspense } from "react";
import { KeyRound } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Card } from "@/components/ui/primitives";
import { getSessionContext, homePathFor } from "@/lib/auth/session";
import { getPublicEnv } from "@/lib/env";

/** Punto de entrada: envía a cada persona a su espacio según su rol. */
export default function Home() {
  if (!getPublicEnv()) return <SetupNotice />;
  return (
    <Suspense fallback={<FullScreenLoader />}>
      <RoleRedirect />
    </Suspense>
  );
}

async function RoleRedirect(): Promise<never> {
  const ctx = await getSessionContext();
  redirect(ctx ? homePathFor(ctx) : "/login");
}

function FullScreenLoader() {
  return (
    <div className="grid flex-1 place-items-center" role="status" aria-label="Cargando">
      <div className="size-8 animate-spin rounded-full border-[3px] border-primary/20 border-t-primary" />
    </div>
  );
}

function SetupNotice() {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center gap-6 px-5 py-12">
      <Logo />
      <Card>
        <div className="flex gap-4">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-warning-soft text-warning">
            <KeyRound className="size-5" aria-hidden />
          </span>
          <div>
            <h1 className="font-semibold">Falta conectar Supabase</h1>
            <p className="mt-1 text-sm text-muted [overflow-wrap:anywhere]">
              Define NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY en .env.local (ver README.md).
            </p>
          </div>
        </div>
      </Card>
    </main>
  );
}
