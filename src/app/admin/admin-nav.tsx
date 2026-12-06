"use client";

import {
  Anchor,
  BadgePercent,
  Bell,
  DollarSign,
  House,
  Landmark,
  Map as MapIcon,
  Ticket,
  Wallet,
} from "lucide-react";

import { SideNav, type SideNavGroup } from "@/components/navigation/side-nav";

const iconClass = "size-4 shrink-0";

const ADMIN_NAV_GROUPS: SideNavGroup[] = [
  {
    label: "Operación diaria",
    items: [
      { href: "/admin", label: "Inicio", icon: <House className={iconClass} />, exact: true },
      { href: "/admin/taquilla", label: "Taquilla", icon: <Ticket className={iconClass} /> },
      { href: "/admin/operacion", label: "Operación", icon: <Anchor className={iconClass} /> },
      { href: "/admin/recargas", label: "Recargas", icon: <Wallet className={iconClass} /> },
      { href: "/admin/caja", label: "Corte de caja", icon: <Landmark className={iconClass} /> },
    ],
  },
  {
    label: "Gestión",
    items: [
      { href: "/admin/tarifas", label: "Tarifas", icon: <DollarSign className={iconClass} /> },
      {
        href: "/admin/descuentos",
        label: "Descuentos",
        icon: <BadgePercent className={iconClass} />,
      },
      { href: "/admin/avisos", label: "Avisos", icon: <Bell className={iconClass} /> },
    ],
  },
  {
    label: "Análisis",
    items: [
      { href: "/admin/mapa", label: "Mapa en vivo", icon: <MapIcon className={iconClass} /> },
    ],
  },
];

export function AdminNav() {
  return <SideNav groups={ADMIN_NAV_GROUPS} tone="brand" />;
}
