"use client";

import { Bell, Car, House, QrCode, User, Wallet } from "lucide-react";
import { useEffect, useState } from "react";

import { BottomNav, type NavItem } from "@/components/navigation/bottom-nav";

const UNREAD_POLL_MS = 30_000;

export const NOTIFICATIONS_UPDATED_EVENT = "paso:notifications-updated";

export function formatUnreadBadge(count: number): string | null {
  if (count <= 0) return null;
  if (count >= 10) return "+9";
  return String(count);
}

/** Barra inferior del pasajero con insignia viva de notificaciones sin leer. */
export function PassengerBottomNav() {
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

  const items: NavItem[] = [
    { href: "/pasajero", label: "Inicio", icon: <House className="size-5" />, exact: true },
    { href: "/pasajero/qr", label: "QR", icon: <QrCode className="size-5" /> },
    { href: "/pasajero/vehiculos", label: "Vehículos", icon: <Car className="size-5" /> },
    { href: "/pasajero/saldo", label: "Saldo", icon: <Wallet className="size-5" /> },
    {
      href: "/pasajero/notificaciones",
      label: "Notificaciones",
      iconOnly: true,
      ariaLabel: `Notificaciones, ${unreadCount} sin leer`,
      badge: formatUnreadBadge(unreadCount),
      icon: <Bell className="size-5" />,
    },
    { href: "/pasajero/cuenta", label: "Cuenta", icon: <User className="size-5" /> },
  ];

  return <BottomNav items={items} />;
}
