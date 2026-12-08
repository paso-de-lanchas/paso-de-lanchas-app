"use client";

import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from "react";

import type {
  AdminNotificationItem,
  AdminNotificationsSnapshot,
} from "@/application/admin-notifications/ports";

const POLL_INTERVAL_MS = 7_000;
const HIGHLIGHT_DURATION_MS = 2_500;

interface AdminNotificationsContextValue extends AdminNotificationsSnapshot {
  highlighted: boolean;
}

const AdminNotificationsContext = createContext<AdminNotificationsContextValue>({
  total: 0,
  items: [],
  highlighted: false,
});

export function formatRelativeMinutes(createdAtIso: string, nowMs: number): string {
  const createdMs = new Date(createdAtIso).getTime();
  if (!Number.isFinite(createdMs)) return "";
  const diffMin = Math.max(0, Math.floor((nowMs - createdMs) / 60_000));
  if (diffMin < 1) return "ahora";
  if (diffMin === 1) return "hace 1 min";
  if (diffMin < 60) return `hace ${diffMin} min`;
  const diffHours = Math.floor(diffMin / 60);
  return diffHours === 1 ? "hace 1 h" : `hace ${diffHours} h`;
}

export function AdminNotificationsProvider({ children }: { children: ReactNode }) {
  const [snapshot, setSnapshot] = useState<AdminNotificationsSnapshot>({ total: 0, items: [] });
  const [highlighted, setHighlighted] = useState(false);
  const [liveAnnouncement, setLiveAnnouncement] = useState("");
  const prevTotalRef = useRef<number | null>(null);
  const highlightTimerRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;

    async function fetchNotifications() {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch("/api/admin/notificaciones", { cache: "no-store" });
        if (!res.ok) return;
        const json = (await res.json()) as {
          total?: unknown;
          items?: unknown;
        };
        if (!active) return;

        const items = Array.isArray(json.items) ? (json.items as AdminNotificationItem[]) : [];
        const total =
          typeof json.total === "number" && Number.isFinite(json.total)
            ? Math.max(0, Math.floor(json.total))
            : items.length;

        const prevTotal = prevTotalRef.current;
        if (prevTotal !== null && total > prevTotal) {
          const newest = items[items.length - 1];
          setLiveAnnouncement(
            newest
              ? `Nueva solicitud: ${newest.title}`
              : `Tienes ${total} solicitudes por confirmar`,
          );
          setHighlighted(true);
          if (highlightTimerRef.current !== null) {
            window.clearTimeout(highlightTimerRef.current);
          }
          highlightTimerRef.current = window.setTimeout(() => {
            setHighlighted(false);
          }, HIGHLIGHT_DURATION_MS);
        }

        prevTotalRef.current = total;
        setSnapshot({ total, items });
      } catch {
        // Sin conexión: conserva el último estado conocido.
      }
    }

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void fetchNotifications();
      }
    };

    void fetchNotifications();
    const timer = window.setInterval(fetchNotifications, POLL_INTERVAL_MS);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", handleVisibility);
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  return (
    <AdminNotificationsContext.Provider value={{ ...snapshot, highlighted }}>
      {children}
      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {liveAnnouncement}
      </div>
    </AdminNotificationsContext.Provider>
  );
}

export function useAdminNotifications(): AdminNotificationsContextValue {
  return useContext(AdminNotificationsContext);
}
