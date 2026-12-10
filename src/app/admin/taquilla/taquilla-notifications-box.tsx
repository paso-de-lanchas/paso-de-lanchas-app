"use client";

import { ArrowRight, Bell } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { cn } from "@/lib/utils";

import { formatRelativeMinutes, useAdminNotifications } from "../admin-notifications-context";

const MAX_TAQUILLA_ITEMS = 5;

/**
 * Cuadro fijo de notificaciones de operación en `/admin/taquilla`,
 * ubicado entre «Fila de lanchas/transbordadores» y «Acciones de taquilla».
 */
export function TaquillaNotificationsBox() {
  const { total, items, highlighted } = useAdminNotifications();
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    queueMicrotask(() => setNowMs(Date.now()));
  }, [items]);

  const visibleItems = items.slice(0, MAX_TAQUILLA_ITEMS);

  return (
    <section
      aria-labelledby="taquilla-notifications-heading"
      className={cn(
        "flex flex-col gap-2.5 rounded-2xl border p-5 shadow-xs transition-colors duration-200 motion-reduce:transition-none",
        highlighted ? "bg-warning-bg/40 border-[#c27803]" : "border-line bg-white",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <h2
          id="taquilla-notifications-heading"
          className="font-heading text-ink flex items-center gap-2 text-base font-bold"
        >
          <Bell className="text-brand-accent size-4 shrink-0" aria-hidden="true" />
          Notificaciones
        </h2>
        {total > 0 ? (
          <span className="bg-sun text-ink rounded-full px-2 py-0.5 text-xs font-bold tabular-nums">
            {total}
          </span>
        ) : null}
      </div>

      {visibleItems.length === 0 ? (
        <p className="text-ink-muted text-xs">Sin solicitudes por confirmar</p>
      ) : (
        <>
          <ul className="divide-line divide-y text-sm">
            {visibleItems.map((item) => (
              <li key={item.id} className="py-2 first:pt-0 last:pb-0">
                <Link
                  href={item.href}
                  className="hover:bg-surface focus-visible:ring-brand-accent/40 block rounded-lg px-1.5 py-1 transition-colors outline-none focus-visible:ring-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-ink text-xs leading-snug font-bold">{item.title}</p>
                    <span className="text-ink-muted shrink-0 text-[11px] tabular-nums">
                      {formatRelativeMinutes(item.createdAtIso, nowMs)}
                    </span>
                  </div>
                  <p className="text-ink-muted mt-0.5 line-clamp-2 text-xs">{item.detail}</p>
                </Link>
              </li>
            ))}
          </ul>

          <Link
            href="/admin/operacion"
            className="text-brand-accent hover:text-brand inline-flex items-center gap-1 pt-1 text-xs font-bold"
          >
            Ver todas en Operación ({total})
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
        </>
      )}
    </section>
  );
}
