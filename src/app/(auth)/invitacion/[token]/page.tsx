import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Building2, CalendarX2 } from "lucide-react";
import { Badge, buttonClass } from "@/components/ui/primitives";
import { getInvitationPreview, signOut } from "@/features/auth/actions";
import { getSessionContext } from "@/lib/auth/session";
import { AcceptAsCurrentUser, NewAccountForm } from "./invitation-forms";

export const metadata: Metadata = { title: "Invitación" };

export default function InvitationPage(props: PageProps<"/invitacion/[token]">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-surface-muted" />}>
      <Invitation params={props.params} />
    </Suspense>
  );
}

const STATE_MESSAGES = {
  expired: "Esta invitación ha caducado. Pide a tu empresa que te envíe una nueva.",
  accepted: "Esta invitación ya se ha utilizado. Inicia sesión con tu cuenta.",
  revoked: "Esta invitación ha sido anulada por la empresa.",
  company_inactive: "La empresa no está activa en este momento.",
} as const;

async function Invitation({ params }: { params: PageProps<"/invitacion/[token]">["params"] }) {
  const { token } = await params;
  const [preview, ctx] = await Promise.all([getInvitationPreview(token), getSessionContext()]);

  if (!preview || preview.state !== "valid") {
    return (
      <div className="text-center">
        <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-warning-soft text-warning">
          <CalendarX2 className="size-6" aria-hidden />
        </span>
        <h1 className="mt-4 text-xl font-bold">Invitación no disponible</h1>
        <p className="mt-2 text-sm text-muted">
          {preview ? STATE_MESSAGES[preview.state as keyof typeof STATE_MESSAGES] : "El enlace no es válido."}
        </p>
        <Link href="/login" className={buttonClass("secondary", "md", "mt-6")}>
          Ir a iniciar sesión
        </Link>
      </div>
    );
  }

  const expires = new Date(preview.expires_at).toLocaleDateString("es-ES", {
    day: "numeric",
    month: "long",
    timeZone: "Europe/Madrid",
  });

  return (
    <>
      <div className="flex items-center gap-3 rounded-2xl border bg-surface p-4">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
          <Building2 className="size-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="truncate font-semibold">{preview.company_name}</p>
          <p className="text-xs text-muted">Válida hasta el {expires}</p>
        </div>
        <Badge tone="primary" className="ml-auto">
          {preview.role_label}
        </Badge>
      </div>

      <h1 className="mt-8 text-2xl font-bold tracking-tight">Únete a tu equipo</h1>

      {ctx ? (
        ctx.email === preview.email ? (
          <>
            <p className="mt-1.5 text-sm text-muted">
              Has iniciado sesión como <strong className="text-foreground">{ctx.email}</strong>.
            </p>
            <AcceptAsCurrentUser token={token} companyName={preview.company_name} />
          </>
        ) : (
          <>
            <p className="mt-1.5 text-sm text-muted">
              Esta invitación es para <strong className="text-foreground">{preview.email}</strong>, pero has iniciado
              sesión como {ctx.email}. Cierra sesión para continuar.
            </p>
            <form action={signOut} className="mt-6">
              <input type="hidden" name="returnTo" value={`/invitacion/${token}`} />
              <button type="submit" className={buttonClass("secondary", "md", "w-full")}>
                Cerrar sesión
              </button>
            </form>
          </>
        )
      ) : (
        <>
          <p className="mt-1.5 text-sm text-muted">
            Crea tu cuenta para <strong className="text-foreground">{preview.email}</strong>. ¿Ya tienes una?{" "}
            <Link href={`/login?next=/invitacion/${encodeURIComponent(token)}`} className="font-medium text-primary hover:underline">
              Inicia sesión
            </Link>
          </p>
          <NewAccountForm token={token} />
        </>
      )}
    </>
  );
}
