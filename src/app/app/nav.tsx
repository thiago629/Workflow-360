"use client";

import { Bell, CalendarDays, Clock3, House, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/app", label: "Inicio", Icon: House, exact: true },
  { href: "/app/jornada", label: "Mi jornada", Icon: Clock3, exact: false },
  { href: "/app/agenda", label: "Agenda", Icon: CalendarDays, exact: false },
  { href: "/app/alertas", label: "Alertas", Icon: Bell, exact: false },
  { href: "/app/perfil", label: "Perfil", Icon: UserRound, exact: false },
] as const;

export function WorkerNav({ unread = 0 }: { unread?: number }) {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Navegación principal"
      className="fixed inset-x-0 bottom-0 z-30 border-t bg-surface/90 pb-safe backdrop-blur-lg md:static md:border-0 md:bg-transparent md:pb-0 md:backdrop-blur-none"
    >
      <ul className="mx-auto flex max-w-md items-stretch justify-around px-2 pt-1.5 md:max-w-none md:justify-start md:gap-1 md:p-0">
        {ITEMS.map(({ href, label, Icon, exact }) => {
          const active = exact ? pathname === href : pathname.startsWith(href);
          return (
            <li key={href} className="flex-1 md:flex-none">
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-medium transition-colors",
                  "md:min-h-10 md:flex-row md:gap-2 md:px-3.5 md:text-sm",
                  active ? "text-primary md:bg-primary-soft" : "text-muted hover:text-foreground",
                )}
              >
                <span className="relative md:mr-1">
                  <Icon className="size-[22px] md:size-4" strokeWidth={active ? 2.4 : 2} aria-hidden />
                  {href === "/app/alertas" && unread > 0 ? (
                    <span className="absolute -right-2 -top-1.5 min-w-4 md:-right-1 md:-top-2 rounded-full bg-danger px-1 text-center text-[10px] font-bold leading-4 text-white">
                      {unread > 9 ? "9+" : unread}
                    </span>
                  ) : null}
                </span>
                {label}
                {href === "/app/alertas" && unread > 0 ? <span className="sr-only"> ({unread} sin leer)</span> : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
