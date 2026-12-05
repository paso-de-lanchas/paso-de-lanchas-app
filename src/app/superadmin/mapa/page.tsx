import type { Metadata } from "next";

import { StaffLiveMapView } from "@/components/live-map/staff-live-map-view";

export const metadata: Metadata = { title: "Mapa en vivo | Superadministrador" };

/** Todas las embarcaciones en tránsito con su ocupación y alertas (RF-081). */
export default function SuperadminMapPage() {
  return (
    <StaffLiveMapView
      role="SUPERADMIN"
      actionLink={{ href: "/superadmin/flota", label: "Ver flota" }}
    />
  );
}
