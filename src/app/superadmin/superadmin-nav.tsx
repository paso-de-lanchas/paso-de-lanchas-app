"use client";

import { House, Laptop, ScrollText, Users } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { isActive, type NavItem } from "@/components/navigation/bottom-nav";
import { cn } from "@/lib/utils";

const iconClass = "size-4 shrink-0";

const SUPERADMIN_NAV_ITEMS: NavItem[] = [
  { href: "/superadmin", label: "Inicio", icon: <House className={iconClass} />, exact: true },
  { href: "/superadmin/personal", label: "Cuentas", icon: <Users className={iconClass} /> },
  {
    href: "/superadmin/computadoras",
    label: "Computadoras",
    icon: <Laptop className={iconClass} />,
  },
  { href: "/superadmin/bitacora", label: "Bitácora", icon: <ScrollText className={iconClass} /> },
];

export function SuperadminNav({ pendingDevicesCount = 0 }: { pendingDevicesCount?: number }) {
  const pathname = usePathname();

  return (
    <nav aria-label="Navegación principal" className="flex flex-wrap items-center gap-1.5">
      {SUPERADMIN_NAV_ITEMS.map((item) => {
        const active = isActive(pathname, item);
        const showBadge = item.href === "/superadmin/computadoras" && pendingDevicesCount > 0;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "inline-flex min-h-10 shrink-0 cursor-pointer touch-manipulation items-center gap-2 rounded-[10px] px-3 text-sm font-bold whitespace-nowrap transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-white/70",
              active
                ? "text-super bg-white shadow-xs"
                : "border-super-border border text-white hover:bg-white/15",
            )}
          >
            <span aria-hidden="true" className={active ? "text-super" : "text-white/85"}>
              {item.icon as ReactNode}
            </span>
            <span>{item.label}</span>
            {showBadge && (
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-[11px] leading-none font-bold tabular-nums",
                  active ? "bg-warning-bg text-warning-ink" : "bg-sun text-ink",
                )}
              >
                {pendingDevicesCount}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
