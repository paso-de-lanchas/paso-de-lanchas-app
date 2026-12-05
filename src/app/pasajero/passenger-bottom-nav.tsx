"use client";

import { Car, House, QrCode, User, Wallet } from "lucide-react";

import { BottomNav, type NavItem } from "@/components/navigation/bottom-nav";

export { formatUnreadBadge, NOTIFICATIONS_UPDATED_EVENT } from "./notification-bell";

const PASSENGER_NAV_ITEMS: NavItem[] = [
  { href: "/pasajero", label: "Inicio", icon: <House className="size-5" />, exact: true },
  { href: "/pasajero/vehiculos", label: "Vehículos", icon: <Car className="size-5" /> },
  {
    href: "/pasajero/qr",
    label: "QR",
    icon: <QrCode className="size-6" />,
    featured: true,
  },
  { href: "/pasajero/saldo", label: "Saldo", icon: <Wallet className="size-5" /> },
  { href: "/pasajero/cuenta", label: "Cuenta", icon: <User className="size-5" /> },
];

/** Barra inferior del pasajero: 5 ítems con QR destacado al centro. */
export function PassengerBottomNav() {
  return <BottomNav items={PASSENGER_NAV_ITEMS} />;
}
