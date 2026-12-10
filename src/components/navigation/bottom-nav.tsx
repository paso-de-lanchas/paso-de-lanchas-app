"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export type NavItem = {
  href: string;
  label: string;
  icon?: ReactNode;
  /** Etiqueta accesible personalizada (p. ej. "Notificaciones, 3 sin leer"). */
  ariaLabel?: string;
  /** Insignia numérica opcional sobre el ícono (p. ej. "3" o "+9"). */
  badge?: string | null;
  /** true = solo se marca activo en esa ruta exacta (para la página de inicio de la sección) */
  exact?: boolean;
  /** true = solo se ve el ícono; el nombre queda para lectores de pantalla (requiere `icon`). */
  iconOnly?: boolean;
  /** true = botón circular elevado al centro de la barra (acción principal como QR). */
  featured?: boolean;
};

export function isActive(pathname: string, item: NavItem) {
  return item.exact ? pathname === item.href : pathname.startsWith(item.href);
}

export function BottomNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Navegación principal"
      className="border-line fixed inset-x-0 bottom-0 z-40 border-t bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-2px_12px_rgb(15_36_51/0.06)] backdrop-blur-sm"
    >
      <div className="mx-auto flex max-w-3xl items-stretch">
        {items.map((item) => {
          const active = isActive(pathname, item);
          if (item.featured) {
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                aria-label={item.ariaLabel}
                className={cn(
                  "pressable focus-visible:ring-brand-accent/40 flex min-h-14 min-w-0 flex-1 cursor-pointer touch-manipulation flex-col items-center justify-end gap-0.5 px-1 pb-1.5 text-[11px] leading-tight transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-inset",
                  active ? "text-brand font-bold" : "text-ink-muted hover:text-ink font-semibold",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "-mt-5 flex size-14 shrink-0 items-center justify-center rounded-full text-white ring-4 ring-white transition-[background-color,box-shadow] duration-150",
                    active
                      ? "bg-brand-accent shadow-[0_8px_20px_rgb(11_94_112/0.38)]"
                      : "bg-brand hover:bg-brand-hover shadow-[0_6px_16px_rgb(11_60_93/0.32)]",
                  )}
                >
                  {item.icon}
                </span>
                <span className="max-w-full truncate">{item.label}</span>
              </Link>
            );
          }
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              aria-label={item.ariaLabel}
              className={cn(
                "focus-visible:ring-brand-accent/40 flex min-h-14 min-w-0 flex-1 cursor-pointer touch-manipulation flex-col items-center justify-center gap-0.5 px-0.5 py-1.5 text-[11px] leading-tight transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-inset sm:px-1",
                item.iconOnly && item.icon ? "flex-[0.7]" : null,
                active ? "text-brand font-bold" : "text-ink-muted hover:text-ink font-medium",
              )}
            >
              {item.icon ? (
                <span
                  aria-hidden="true"
                  className={cn(
                    "relative flex items-center justify-center rounded-full px-2.5 py-1 transition-colors duration-150 sm:px-3",
                    active ? "bg-brand/10 text-brand" : "bg-transparent",
                  )}
                >
                  {item.icon}
                  {item.badge ? (
                    <span className="absolute -top-0.5 right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#a32020] px-1 text-[10px] leading-none font-bold text-white tabular-nums ring-2 ring-white">
                      {item.badge}
                    </span>
                  ) : null}
                </span>
              ) : null}
              <span className={item.iconOnly && item.icon ? "sr-only" : "max-w-full truncate"}>
                {item.label}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
