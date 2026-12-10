import { Suspense } from "react";
import { ConnectionBanner } from "@/components/connection-banner";

import { PassengerBottomNav } from "./passenger-bottom-nav";

export default function PassengerLayout({ children }: LayoutProps<"/pasajero">) {
  return (
    <>
      <ConnectionBanner />
      <div className="flex-1 pb-[calc(5rem+env(safe-area-inset-bottom))]">{children}</div>
      <Suspense fallback={null}>
        <PassengerBottomNav />
      </Suspense>
    </>
  );
}
