"use client";

import {
  Anchor,
  BadgePercent,
  CalendarRange,
  House,
  Landmark,
  Map as MapIcon,
  Ticket,
  Wallet,
} from "lucide-react";

import { SideNav, type SideNavGroup } from "@/components/navigation/side-nav";

import { useAdminNotifications } from "./admin-notifications-context";

const iconClass = "size-4 shrink-0";

function buildAdminNavGroups(pendingCount: number): SideNavGroup[] {
  return [
    {
      label: "Inicio",
      items: [
        { href: "/admin", label: "Inicio", icon: <House className={iconClass} />, exact: true },
      ],
    },
    {
      label: "Operación diaria",
      items: [
        { href: "/admin/taquilla", label: "Taquilla", icon: <Ticket className={iconClass} /> },
        {
          href: "/admin/operacion",
          label: "Operación",
          icon: <Anchor className={iconClass} />,
          badge: pendingCount > 0 ? pendingCount : undefined,
          ariaLabel:
            pendingCount > 0
              ? `Operación, ${pendingCount} ${pendingCount === 1 ? "solicitud por confirmar" : "solicitudes por confirmar"}`
              : undefined,
        },
        { href: "/admin/recargas", label: "Recargas", icon: <Wallet className={iconClass} /> },
        { href: "/admin/caja", label: "Corte de caja", icon: <Landmark className={iconClass} /> },
      ],
    },
    {
      label: "Gestión",
      items: [
        {
          href: "/admin/descuentos",
          label: "Descuentos",
          icon: <BadgePercent className={iconClass} />,
        },
      ],
    },
    {
      label: "Análisis",
      items: [
        {
          href: "/admin/ingresos",
          label: "Ingresos por día",
          icon: <CalendarRange className={iconClass} />,
        },
        { href: "/admin/mapa", label: "Mapa en vivo", icon: <MapIcon className={iconClass} /> },
      ],
    },
  ];
}

export function AdminNav() {
  const { total } = useAdminNotifications();
  return <SideNav groups={buildAdminNavGroups(total)} tone="brand" />;
}
