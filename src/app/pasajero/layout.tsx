import { Suspense } from "react";

import { PassengerBottomNav } from "./passenger-bottom-nav";

export default function PassengerLayout({ children }: LayoutProps<"/pasajero">) {
  return (
    <>
      <div className="flex-1 pb-[calc(5rem+env(safe-area-inset-bottom))]">{children}</div>
      <Suspense fallback={null}>
        <PassengerBottomNav />
      </Suspense>
    </>
  );
}
