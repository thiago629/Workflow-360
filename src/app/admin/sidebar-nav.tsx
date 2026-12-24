"use client";

import {
  BarChart3,
  Bell,
  Building2,
  CalendarDays,
  ClipboardList,
  Clock3,
  FileText,
  LayoutDashboard,
  MapPin,
  Settings,
  Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

type Item = { href: string; label: string; Icon: typeof Users; exact?: boolean; adminOnly?: boolean; superOnly?: boolean };

const ITEMS: Item[] = [
  { href: "/admin", label: "Inicio", Icon: LayoutDashboard, exact: true },
  { href: "/admin/empresas", label: "Empresas", Icon: Building2, superOnly: true },
  { href: "/admin/trabajadores", label: "Trabajadores", Icon: Users },
  { href: "/admin/control-horario", label: "Control horario", Icon: Clock3 },
  { href: "/admin/ubicaciones", label: "Ubicaciones", Icon: MapPin },
  { href: "/admin/tareas", label: "Tareas", Icon: ClipboardList },
  { href: "/admin/calendario", label: "Calendario", Icon: CalendarDays },
  { href: "/admin/informes", label: "Informes", Icon: BarChart3 },
  { href: "/admin/documentos", label: "Documentos", Icon: FileText },
  { href: "/admin/notificaciones", label: "Notificaciones", Icon: Bell },
  { href: "/admin/configuracion", label: "Configuración", Icon: Settings, adminOnly: true },
];

export function SidebarNav({
  orientation = "vertical",
  isAdmin = false,
  isSuperadmin = false,
  pending = 0,
}: {
  orientation?: "vertical" | "horizontal";
  isAdmin?: boolean;
  isSuperadmin?: boolean;
  pending?: number;
}) {
  const pathname = usePathname();
  const items = ITEMS.filter((i) => (!i.adminOnly || isAdmin) && (!i.superOnly || isSuperadmin));
  return (
    <nav aria-label="Panel de administración">
      <ul className={cn(orientation === "vertical" ? "space-y-0.5" : "flex gap-1 overflow-x-auto pb-1")}>
        {items.map(({ href, label, Icon, exact }) => {
          const active = exact ? pathname === href : pathname.startsWith(href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 whitespace-nowrap rounded-xl px-3 py-2 text-sm font-medium transition-colors",
                  active ? "bg-primary text-white shadow-sm" : "text-white/65 hover:bg-white/5 hover:text-white",
                )}
              >
                <Icon className="size-[18px]" aria-hidden />
                {label}
                {href === "/admin/control-horario" && pending > 0 ? (
                  <span className="ml-auto rounded-full bg-warning px-1.5 text-[11px] font-bold leading-5 text-navy">
                    {pending}
                    <span className="sr-only"> correcciones pendientes</span>
                  </span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
