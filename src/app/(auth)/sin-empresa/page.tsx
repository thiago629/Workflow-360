import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Building2 } from "lucide-react";
import { buttonClass } from "@/components/ui/primitives";
import { signOut } from "@/features/auth/actions";
import { getSessionContext } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Sin empresa asignada" };

export default function NoCompanyPage() {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-surface-muted" />}>
      <NoCompany />
    </Suspense>
  );
}

async function NoCompany() {
  const ctx = await getSessionContext();
  if (!ctx) redirect("/login");
  if (ctx.active) redirect("/");
  return (
    <div className="text-center">
      <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-primary-soft text-primary">
        <Building2 className="size-6" aria-hidden />
      </span>
      <h1 className="mt-4 text-xl font-bold">Tu cuenta no tiene empresa activa</h1>
      <p className="mt-2 text-sm text-muted">
        Has iniciado sesión como {ctx.email}, pero no perteneces a ninguna empresa activa o tu acceso ha sido
        desactivado. Contacta con tu responsable para recibir una invitación.
      </p>
      <form action={signOut} className="mt-6">
        <button type="submit" className={buttonClass("secondary", "md", "w-full")}>
          Cerrar sesión
        </button>
      </form>
    </div>
  );
}
