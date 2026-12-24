import Link from "next/link";
import { LogoMark } from "@/components/brand/logo";
import { WorkerNav } from "./nav";

/**
 * Aplicación del trabajador: mobile-first, barra inferior en móvil y
 * navegación superior en tablet/escritorio. El contenido que depende de la
 * sesión vive en cada página, dentro de <Suspense>.
 */
export default function WorkerLayout({ children }: LayoutProps<"/app">) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-20 border-b bg-surface/90 pt-safe backdrop-blur-lg">
        <div className="mx-auto flex h-14 w-full max-w-3xl items-center gap-4 px-4">
          <Link href="/app" className="flex items-center gap-2 font-bold tracking-[0.06em]" aria-label="WORKFLOW 360, inicio">
            <LogoMark className="size-8" />
            <span className="text-sm">
              WORKFLOW <span className="text-primary">360</span>
            </span>
          </Link>
          <div className="ml-auto hidden md:block">
            <WorkerNav />
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-28 pt-5 md:pb-10">{children}</main>
      <div className="md:hidden">
        <WorkerNav />
      </div>
    </div>
  );
}
