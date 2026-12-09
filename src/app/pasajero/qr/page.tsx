import type { Metadata } from "next";
import { Suspense } from "react";

import { SkeletonQr } from "@/components/ui/skeleton";
import { isDiscountActive } from "@/domain/account/discount";
import { createPrismaBoardingQueries } from "@/infrastructure/boarding/prisma-boarding-queries";
import { prisma } from "@/infrastructure/db/prisma";
import { prismaFareRepository } from "@/infrastructure/fares/prisma-fare-repository";
import { requireRole } from "@/lib/auth/require-role";
import type { PassengerCategory } from "@/lib/qr-storage";

import { QrScreen } from "./qr-screen";

export const metadata: Metadata = { title: "Mi QR para abordar" };

function QrLoadingShell() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-3.5 px-4 pt-[max(env(safe-area-inset-top),1rem)] pb-6">
      <SkeletonQr />
    </main>
  );
}

async function QrContent() {
  const user = await requireRole("PASSENGER");
  const now = new Date();
  const fareRepo = prismaFareRepository(prisma);
  const boardingQueries = createPrismaBoardingQueries(prisma);

  const [approvedDiscount, currentFares, initialBoarding, initialTrips] = await Promise.all([
    prisma.discountRequest.findFirst({
      where: { userId: user.id, status: "APPROVED" },
      orderBy: [{ reviewedAt: "desc" }, { createdAt: "desc" }],
      select: { discountType: true, status: true, validUntil: true },
    }),
    fareRepo.listCurrentFares(now),
    boardingQueries.findCurrentPassengerBoarding(user.id),
    boardingQueries.findActivePassengerTrips(user.id),
  ]);

  const passengerCategory: PassengerCategory =
    approvedDiscount && isDiscountActive(approvedDiscount, now)
      ? approvedDiscount.discountType
      : "GENERAL";

  const boatFares = currentFares.filter((fare) => fare.vesselKind === "BOAT");
  const matchingBoatFare =
    boatFares.find((fare) => fare.category === passengerCategory) ??
    boatFares.find((fare) => fare.category === "GENERAL") ??
    null;
  const ferryPedestrianFare =
    currentFares.find((fare) => fare.vesselKind === "FERRY" && fare.category === "PEDESTRIAN") ??
    null;

  return (
    <QrScreen
      userId={user.id}
      passengerName={user.fullName}
      passengerCategory={passengerCategory}
      boatFareCents={matchingBoatFare ? matchingBoatFare.amount.cents : null}
      ferryPedestrianFareCents={ferryPedestrianFare ? ferryPedestrianFare.amount.cents : null}
      initialBoarding={initialBoarding}
      initialTrips={initialTrips}
    />
  );
}

export default function QrPage() {
  return (
    <Suspense fallback={<QrLoadingShell />}>
      <QrContent />
    </Suspense>
  );
}
