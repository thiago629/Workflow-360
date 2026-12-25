import type { Metadata } from "next";
import { WifiOff } from "lucide-react";
import { LogoMark } from "@/components/brand/logo";
import { RetryButton } from "./retry-button";

export const metadata: Metadata = { title: "Sin conexión" };

export default function OfflinePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-5 px-6 text-center">
      <LogoMark className="size-12" />
      <span className="grid size-14 place-items-center rounded-2xl bg-warning-soft text-warning">
        <WifiOff className="size-7" aria-hidden />
      </span>
      <h1 className="text-2xl font-bold tracking-tight">Sin conexión</h1>
      <p className="text-muted">
        Ahora mismo no hay internet. <strong className="text-foreground">No se puede fichar sin conexión</strong>: un fichaje solo cuenta
        cuando el servidor lo confirma, así nunca verás como guardado algo que no lo está.
      </p>
      <p className="text-sm text-muted">Cuando vuelva la conexión, abre la app y registra tu fichaje con la hora real.</p>
      <RetryButton />
    </main>
  );
}
