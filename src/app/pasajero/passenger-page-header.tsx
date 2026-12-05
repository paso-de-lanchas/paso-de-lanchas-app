import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { NotificationBell } from "./notification-bell";

export interface PassengerPageHeaderProps {
  title: string;
  subtitle?: string;
  backHref?: string;
  backLabel?: string;
  /** Oculta la campana si la pantalla es la propia bandeja de notificaciones. */
  showBell?: boolean;
  rightSlot?: ReactNode;
}

/**
 * Encabezado reutilizable de las pantallas principales del pasajero:
 * botón circular para volver (44 px), título `h1` y campana de notificaciones arriba a la derecha.
 */
export function PassengerPageHeader({
  title,
  subtitle,
  backHref = "/pasajero",
  backLabel = "Volver al inicio",
  showBell = true,
  rightSlot,
}: PassengerPageHeaderProps) {
  return (
    <header className="flex items-start justify-between gap-2.5">
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <Link
          href={backHref}
          aria-label={backLabel}
          className="pressable border-line text-ink hover:border-brand/40 focus-visible:ring-brand-accent/40 flex size-11 shrink-0 cursor-pointer touch-manipulation items-center justify-center rounded-full border bg-white outline-none focus-visible:ring-4"
        >
          <ChevronLeft className="size-5" aria-hidden="true" />
        </Link>
        <div className="min-w-0">
          <h1 className="font-heading text-brand text-[22px] leading-tight font-bold tracking-[-0.02em]">
            {title}
          </h1>
          {subtitle ? <p className="text-ink-muted mt-0.5 text-xs">{subtitle}</p> : null}
        </div>
      </div>

      {rightSlot ?? (showBell ? <NotificationBell /> : null)}
    </header>
  );
}
