import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import { FormMessage } from "@/components/ui/form";
import { ResetRequestForm } from "./reset-request-form";

export const metadata: Metadata = { title: "Recuperar acceso" };

export default function RecoverPage(props: PageProps<"/recuperar">) {
  return (
    <>
      <Link href="/login" className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Volver
      </Link>
      <h1 className="text-2xl font-bold tracking-tight">Recuperar acceso</h1>
      <p className="mt-1.5 text-sm text-muted">Te enviaremos un enlace para crear una contraseña nueva.</p>
      <Suspense>
        <LinkError searchParams={props.searchParams} />
      </Suspense>
      <ResetRequestForm />
    </>
  );
}

async function LinkError({ searchParams }: { searchParams: PageProps<"/recuperar">["searchParams"] }) {
  const { error } = await searchParams;
  if (error !== "enlace") return null;
  return (
    <div className="mt-6">
      <FormMessage>El enlace no es válido o ha caducado. Solicita uno nuevo.</FormMessage>
    </div>
  );
}
