import type { Metadata } from "next";

import { StaffLiveMapView } from "@/components/live-map/staff-live-map-view";

export const metadata: Metadata = { title: "Mapa en vivo | Administrador" };

/** Todas las embarcaciones en tránsito con su ocupación y alertas (RF-081). */
export default function AdminMapPage() {
  return (
    <StaffLiveMapView
      role="ADMIN"
      actionLink={{ href: "/admin/operacion", label: "Ir a Operación" }}
    />
  );
}
