"use client";

import {
  Anchor,
  BadgePercent,
  BarChart3,
  Bell,
  DollarSign,
  House,
  Landmark,
  Map as MapIcon,
  Ship,
  Ticket,
  Users,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { isActive, type NavItem } from "@/components/navigation/bottom-nav";
import { cn } from "@/lib/utils";

interface NavGroup {
  label: string;
  items: NavItem[];
}

const iconClass = "size-4 shrink-0";

const ADMIN_NAV_GROUPS: NavGroup[] = [
  {
    label: "Operación diaria",
    items: [
      { href: "/admin", label: "Inicio", icon: <House className={iconClass} />, exact: true },
      { href: "/admin/taquilla", label: "Taquilla", icon: <Ticket className={iconClass} /> },
      { href: "/admin/operacion", label: "Operación", icon: <Anchor className={iconClass} /> },
      { href: "/admin/recargas", label: "Recargas", icon: <Wallet className={iconClass} /> },
      { href: "/admin/caja", label: "Corte de caja", icon: <Landmark className={iconClass} /> },
    ],
  },
  {
    label: "Gestión",
    items: [
      { href: "/admin/flota", label: "Flota", icon: <Ship className={iconClass} /> },
      { href: "/admin/choferes", label: "Choferes", icon: <Users className={iconClass} /> },
      { href: "/admin/tarifas", label: "Tarifas", icon: <DollarSign className={iconClass} /> },
      {
        href: "/admin/descuentos",
        label: "Descuentos",
        icon: <BadgePercent className={iconClass} />,
      },
      { href: "/admin/avisos", label: "Avisos", icon: <Bell className={iconClass} /> },
    ],
  },
  {
    label: "Análisis",
    items: [
      { href: "/admin/reportes", label: "Reportes", icon: <BarChart3 className={iconClass} /> },
      { href: "/admin/mapa", label: "Mapa en vivo", icon: <MapIcon className={iconClass} /> },
    ],
  },
];

function NavLinkItem({
  item,
  active,
  compact = false,
}: {
  item: NavItem;
  active: boolean;
  compact?: boolean;
}) {
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "focus-visible:ring-brand-accent/40 flex shrink-0 cursor-pointer touch-manipulation items-center gap-2.5 rounded-xl font-semibold whitespace-nowrap transition-colors duration-150 outline-none focus-visible:ring-2",
        compact ? "min-h-10 px-3 text-xs sm:text-sm" : "min-h-11 px-3 text-sm",
        active ? "bg-brand text-white shadow-xs" : "text-ink hover:bg-surface hover:text-brand",
      )}
    >
      <span aria-hidden="true" className={active ? "text-white" : "text-ink-muted"}>
        {item.icon as ReactNode}
      </span>
      <span>{item.label}</span>
    </Link>
  );
}

export function AdminNav() {
  const pathname = usePathname();
  const flatItems = ADMIN_NAV_GROUPS.flatMap((group) => group.items);

  return (
    <aside className="border-line border-b bg-white lg:sticky lg:top-[61px] lg:h-[calc(100vh-61px)] lg:w-60 lg:shrink-0 lg:overflow-y-auto lg:border-r lg:border-b-0 print:hidden">
      <nav aria-label="Navegación principal" className="p-2 lg:p-3">
        {/* Escritorio: navegación lateral agrupada */}
        <div className="hidden lg:flex lg:flex-col lg:gap-4">
          {ADMIN_NAV_GROUPS.map((group) => (
            <div key={group.label} className="space-y-1">
              <p className="text-ink-muted px-3 pt-1 text-[11px] font-bold tracking-wider uppercase">
                {group.label}
              </p>
              <div className="flex flex-col gap-0.5">
                {group.items.map((item) => (
                  <NavLinkItem key={item.href} item={item} active={isActive(pathname, item)} />
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Tablet y móvil: barra horizontal desplazable */}
        <div className="flex gap-1.5 overflow-x-auto pb-0.5 lg:hidden">
          {flatItems.map((item) => (
            <NavLinkItem key={item.href} item={item} active={isActive(pathname, item)} compact />
          ))}
        </div>
      </nav>
    </aside>
  );
}
