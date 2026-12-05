"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

const UNREAD_POLL_MS = 30_000;

export const NOTIFICATIONS_UPDATED_EVENT = "paso:notifications-updated";

export function formatUnreadBadge(count: number): string | null {
  if (count <= 0) return null;
  if (count >= 10) return "+9";
  return String(count);
}

/**
 * Campana de notificaciones del encabezado del pasajero: consulta cada 30 s solo cuando la
 * pestaña está visible y escucha actualizaciones inmediatas desde `/pasajero/notificaciones`.
 */
export function NotificationBell() {
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    let active = true;

    async function fetchUnread() {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch("/api/pasajero/notificaciones/no-leidas", { cache: "no-store" });
        if (!res.ok) return;
        const body = (await res.json()) as { unreadCount?: unknown };
        if (active && typeof body.unreadCount === "number" && Number.isFinite(body.unreadCount)) {
          setUnreadCount(Math.max(0, Math.floor(body.unreadCount)));
        }
      } catch {
        // Sin señal: conserva el último contador.
      }
    }

    const handleCustomUpdate = (event: Event) => {
      const detail = (event as CustomEvent<{ unreadCount?: number }>).detail;
      if (detail && typeof detail.unreadCount === "number") {
        setUnreadCount(Math.max(0, Math.floor(detail.unreadCount)));
      } else {
        void fetchUnread();
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void fetchUnread();
      }
    };

    void fetchUnread();
    const timer = window.setInterval(fetchUnread, UNREAD_POLL_MS);
    window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, handleCustomUpdate);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener(NOTIFICATIONS_UPDATED_EVENT, handleCustomUpdate);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  const badge = formatUnreadBadge(unreadCount);

  return (
    <Link
      href="/pasajero/notificaciones"
      aria-label={`Notificaciones, ${unreadCount} sin leer`}
      className="pressable border-line text-ink hover:border-brand/40 hover:text-brand focus-visible:ring-brand-accent/40 relative flex size-11 shrink-0 cursor-pointer touch-manipulation items-center justify-center rounded-full border bg-white shadow-[0_1px_2px_rgb(15_36_51/0.05)] outline-none focus-visible:ring-4"
    >
      <Bell className="size-5" aria-hidden="true" />
      {badge ? (
        <span
          aria-hidden="true"
          className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#a32020] px-1 text-[10px] leading-none font-bold text-white tabular-nums ring-2 ring-white"
        >
          {badge}
        </span>
      ) : null}
    </Link>
  );
}
