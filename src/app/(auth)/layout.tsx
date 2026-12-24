import { CalendarClock, MapPin, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/brand/logo";

const POINTS = [
  { Icon: CalendarClock, text: "Registra tu jornada y organiza tu agenda en segundos" },
  { Icon: MapPin, text: "Ubicaciones registradas solo cuando tú lo decides" },
  { Icon: ShieldCheck, text: "Datos de cada empresa aislados y protegidos" },
];

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <aside className="relative hidden overflow-hidden bg-navy p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div
          aria-hidden
          className="pointer-events-none absolute -right-40 -top-40 size-[520px] rounded-full border-[56px] border-primary/25"
        />
        <Logo inverted />
        <div className="relative max-w-md">
          <h2 className="text-3xl font-bold leading-tight tracking-tight">
            Una plataforma. Todas tus empresas. <span className="text-[#60A5FA]">Todo organizado.</span>
          </h2>
          <ul className="mt-8 space-y-4">
            {POINTS.map(({ Icon, text }) => (
              <li key={text} className="flex items-center gap-3 text-sm text-white/75">
                <span className="grid size-9 place-items-center rounded-xl bg-white/10">
                  <Icon className="size-4" aria-hidden />
                </span>
                {text}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-white/40">WORKFLOW 360 · Workforce Management Platform</p>
      </aside>
      <main className="flex flex-col px-5 pb-10 pt-safe sm:px-10">
        <div className="py-6 lg:hidden">
          <Logo />
        </div>
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-6">{children}</div>
      </main>
    </div>
  );
}
