import type { Metadata } from "next";
import { Suspense } from "react";
import { ContinueWithoutMfa, VerifyForm } from "@/features/mfa/mfa-ui";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "@/features/auth/actions";
import { safeNextPath } from "@/lib/validation";

export const metadata: Metadata = { title: "Verificación en dos pasos" };

export default function VerifyPage(props: PageProps<"/verificar">) {
  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight">Verificación en dos pasos</h1>
      <p className="mt-1.5 text-sm text-muted">Abre tu app de autenticación y escribe el código de 6 cifras de WORKFLOW 360.</p>
      <div className="mt-8">
        <Suspense fallback={<div className="h-40 animate-pulse rounded-2xl bg-surface-muted" />}>
          <VerifyWithNext searchParams={props.searchParams} />
        </Suspense>
      </div>
      <form action={signOut} className="mt-6 text-center">
        <button type="submit" className="text-sm font-medium text-muted hover:text-foreground hover:underline">
          Entrar con otra cuenta
        </button>
      </form>
      <p className="mt-4 text-center text-xs text-muted">¿Has perdido el móvil? Pide a tu administrador que restablezca tu acceso.</p>
    </>
  );
}

async function VerifyWithNext({ searchParams }: { searchParams: PageProps<"/verificar">["searchParams"] }) {
  const { next } = await searchParams;
  const target = safeNextPath(next) ?? "/";
  const supabase = await createClient();
  const { data } = await supabase.auth.mfa.listFactors();
  if (!data?.totp.some((f) => f.status === "verified")) return <ContinueWithoutMfa next={target} />;
  return <VerifyForm next={target} />;
}
