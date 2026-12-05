"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { isActive, type NavItem } from "@/components/navigation/bottom-nav";
import { cn } from "@/lib/utils";

export interface SideNavItem extends Omit<NavItem, "badge"> {
  /** Insignia numérica o corta opcional (p. ej. solicitudes pendientes). */
  badge?: number | string | null;
}

export interface SideNavGroup {
  label: string;
  items: SideNavItem[];
}

export type SideNavTone = "brand" | "super";

interface SideNavProps {
  groups: SideNavGroup[];
  tone?: SideNavTone;
  ariaLabel?: string;
}

const TONE_CLASSES: Record<SideNavTone, { focus: string; active: string; inactive: string }> = {
  brand: {
    focus: "focus-visible:ring-brand-accent/40",
    active: "bg-brand text-white shadow-xs",
    inactive: "text-ink hover:bg-surface hover:text-brand",
  },
  super: {
    focus: "focus-visible:ring-super/40",
    active: "bg-super text-white shadow-xs",
    inactive: "text-ink hover:bg-surface hover:text-super",
  },
};

function hasBadge(badge: SideNavItem["badge"]): badge is number | string {
  if (badge === undefined || badge === null || badge === "") return false;
  if (typeof badge === "number") return badge > 0;
  return true;
}

function SideNavLinkItem({
  item,
  active,
  tone,
  compact = false,
}: {
  item: SideNavItem;
  active: boolean;
  tone: SideNavTone;
  compact?: boolean;
}) {
  const styles = TONE_CLASSES[tone];
  const showBadge = hasBadge(item.badge);

  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      aria-label={item.ariaLabel}
      className={cn(
        "flex shrink-0 cursor-pointer touch-manipulation items-center gap-2.5 rounded-xl font-semibold whitespace-nowrap transition-colors duration-150 outline-none focus-visible:ring-2",
        styles.focus,
        compact ? "min-h-10 px-3 text-xs sm:text-sm" : "min-h-11 px-3 text-sm",
        active ? styles.active : styles.inactive,
      )}
    >
      {item.icon ? (
        <span aria-hidden="true" className={active ? "text-white" : "text-ink-muted"}>
          {item.icon as ReactNode}
        </span>
      ) : null}
      <span>{item.label}</span>
      {showBadge ? (
        <span
          className={cn(
            "rounded-full px-1.5 py-0.5 text-[11px] leading-none font-bold tabular-nums",
            !compact && "ml-auto",
            active ? "bg-warning-bg text-warning-ink" : "bg-sun text-ink",
          )}
        >
          {item.badge}
        </span>
      ) : null}
    </Link>
  );
}

export function SideNav({
  groups,
  tone = "brand",
  ariaLabel = "Navegación principal",
}: SideNavProps) {
  const pathname = usePathname();
  const flatItems = groups.flatMap((group) => group.items);

  return (
    <aside className="border-line border-b bg-white lg:sticky lg:top-[61px] lg:h-[calc(100vh-61px)] lg:w-60 lg:shrink-0 lg:overflow-y-auto lg:border-r lg:border-b-0 print:hidden">
      <nav aria-label={ariaLabel} className="p-2 lg:p-3">
        {/* Escritorio: navegación lateral agrupada */}
        <div className="hidden lg:flex lg:flex-col lg:gap-4">
          {groups.map((group) => (
            <div key={group.label} className="space-y-1">
              <p className="text-ink-muted px-3 pt-1 text-[11px] font-bold tracking-wider uppercase">
                {group.label}
              </p>
              <div className="flex flex-col gap-0.5">
                {group.items.map((item) => (
                  <SideNavLinkItem
                    key={item.href}
                    item={item}
                    active={isActive(pathname, {
                      href: item.href,
                      label: item.label,
                      exact: item.exact,
                    })}
                    tone={tone}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Tablet y móvil: barra horizontal desplazable */}
        <div className="flex gap-1.5 overflow-x-auto pb-0.5 lg:hidden">
          {flatItems.map((item) => (
            <SideNavLinkItem
              key={item.href}
              item={item}
              active={isActive(pathname, { href: item.href, label: item.label, exact: item.exact })}
              tone={tone}
              compact
            />
          ))}
        </div>
      </nav>
    </aside>
  );
}
