import type { Metadata } from "next";

import { OfflineHome } from "./offline-home";

export const metadata: Metadata = { title: "Sin conexión" };

export default function OfflinePage() {
  return <OfflineHome />;
}
