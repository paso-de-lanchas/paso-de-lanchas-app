"use client";

import { ArrowRight, Bell, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

import { formatRelativeMinutes, useAdminNotifications } from "./admin-notifications-context";

/**
 * Campana de notificaciones de operación en la barra superior del administrador.
 * Se muestra en todas las pantallas de `/admin` excepto `/admin/taquilla` (donde hay un cuadro fijo).
 */
export function AdminNotificationBell() {
  const pathname = usePathname();
  const { total, items, highlighted } = useAdminNotifications();
  const [open, setOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  const isTaquilla = pathname === "/admin/taquilla" || pathname.startsWith("/admin/taquilla/");

  useEffect(() => {
    if (!open) return;
    queueMicrotask(() => setNowMs(Date.now()));
    closeButtonRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    }

    function handlePointerDown(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handlePointerDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handlePointerDown);
    };
  }, [open]);

  if (isTaquilla) return null;

  const badgeText = total > 99 ? "+99" : total > 0 ? String(total) : null;
  const ariaLabel =
    total === 0
      ? "Notificaciones de operación, sin solicitudes por confirmar"
      : `Notificaciones de operación, ${total} ${total === 1 ? "solicitud por confirmar" : "solicitudes por confirmar"}`;

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls="admin-notifications-popover"
        onClick={() => setOpen((prev) => !prev)}
        className={cn(
          "pressable relative inline-flex size-11 shrink-0 cursor-pointer touch-manipulation items-center justify-center rounded-xl border text-white transition-colors duration-200 outline-none focus-visible:ring-2 focus-visible:ring-white/70 motion-reduce:transition-none",
          highlighted ? "border-sun bg-sun/30" : "border-white/30 bg-white/10 hover:bg-white/20",
        )}
      >
        <Bell className="size-5" aria-hidden="true" />
        {badgeText ? (
          <span
            aria-hidden="true"
            className="bg-sun text-ink absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] leading-none font-bold tabular-nums ring-2 ring-[#0b3c5d]"
          >
            {badgeText}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          id="admin-notifications-popover"
          role="dialog"
          aria-label="Solicitudes de operación por confirmar"
          className="border-line text-ink absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border bg-white p-4 shadow-lg sm:w-96"
        >
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="font-heading text-ink text-sm font-bold">
                Notificaciones de operación
              </h2>
              {total > 0 ? (
                <span className="bg-sun text-ink rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums">
                  {total}
                </span>
              ) : null}
            </div>
            <button
              ref={closeButtonRef}
              type="button"
              onClick={() => {
                setOpen(false);
                buttonRef.current?.focus();
              }}
              aria-label="Cerrar panel de notificaciones"
              className="text-ink-muted hover:text-ink focus-visible:ring-brand-accent/40 flex size-8 cursor-pointer items-center justify-center rounded-lg outline-none focus-visible:ring-2"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>

          {items.length === 0 ? (
            <p className="text-ink-muted py-3 text-xs">Sin solicitudes por confirmar.</p>
          ) : (
            <ul className="divide-line max-h-72 divide-y overflow-y-auto">
              {items.map((item) => (
                <li key={item.id} className="py-2.5 first:pt-0 last:pb-0">
                  <Link
                    href={item.href}
                    onClick={() => setOpen(false)}
                    className="hover:bg-surface focus-visible:ring-brand-accent/40 block rounded-lg px-2 py-1.5 transition-colors outline-none focus-visible:ring-2"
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
          )}

          <div className="border-line mt-3 border-t pt-3">
            <Link
              href="/admin/operacion"
              onClick={() => setOpen(false)}
              className="bg-brand hover:bg-brand-hover inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-bold text-white"
            >
              Ir a Operación
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
