"use client";

import {
  BadgePercent,
  BarChart3,
  Bell,
  DollarSign,
  House,
  Laptop,
  Map as MapIcon,
  ScrollText,
  Ship,
  UserCheck,
  Users,
} from "lucide-react";

import { SideNav, type SideNavGroup } from "@/components/navigation/side-nav";

const iconClass = "size-4 shrink-0";

function buildSuperadminNavGroups(pendingDevicesCount: number): SideNavGroup[] {
  return [
    {
      label: "Inicio",
      items: [
        {
          href: "/superadmin",
          label: "Inicio",
          icon: <House className={iconClass} />,
          exact: true,
        },
      ],
    },
    {
      label: "Gestión",
      items: [
        { href: "/superadmin/flota", label: "Flota", icon: <Ship className={iconClass} /> },
        {
          href: "/superadmin/choferes",
          label: "Choferes",
          icon: <UserCheck className={iconClass} />,
        },
        {
          href: "/superadmin/tarifas",
          label: "Tarifas",
          icon: <DollarSign className={iconClass} />,
        },
        {
          href: "/superadmin/descuentos",
          label: "Descuentos",
          icon: <BadgePercent className={iconClass} />,
        },
        {
          href: "/superadmin/avisos",
          label: "Avisos y horario",
          icon: <Bell className={iconClass} />,
        },
      ],
    },
    {
      label: "Análisis",
      items: [
        {
          href: "/superadmin/reportes",
          label: "Reportes",
          icon: <BarChart3 className={iconClass} />,
        },
        {
          href: "/superadmin/mapa",
          label: "Mapa en vivo",
          icon: <MapIcon className={iconClass} />,
        },
      ],
    },
    {
      label: "Sistema",
      items: [
        { href: "/superadmin/personal", label: "Cuentas", icon: <Users className={iconClass} /> },
        {
          href: "/superadmin/computadoras",
          label: "Computadoras",
          icon: <Laptop className={iconClass} />,
          badge: pendingDevicesCount > 0 ? pendingDevicesCount : undefined,
        },
        {
          href: "/superadmin/bitacora",
          label: "Bitácora",
          icon: <ScrollText className={iconClass} />,
        },
      ],
    },
  ];
}

export function SuperadminNav({ pendingDevicesCount = 0 }: { pendingDevicesCount?: number }) {
  return <SideNav groups={buildSuperadminNavGroups(pendingDevicesCount)} tone="super" />;
}
