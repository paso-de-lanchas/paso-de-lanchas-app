import type { Metadata } from "next";
import { Suspense } from "react";

import { systemClock } from "@/application/shared/ports";
import { toDriverTodayTripsView, toDriverVesselView } from "@/application/trips/driver-views";
import { createListDriverTodayTrips } from "@/application/trips/list-driver-today-trips";
import { createListMyVessels } from "@/application/trips/list-my-vessels";
import { extractFirstName } from "@/domain/map/crossing-route";
import { prisma } from "@/infrastructure/db/prisma";
import { PrismaDriverTodayTripsReader } from "@/infrastructure/trips/prisma-driver-today-trips-reader";
import { PrismaDriverVesselsReader } from "@/infrastructure/trips/prisma-driver-vessels-reader";
import { getCrossingMinutes, getMaxTripMinutes } from "@/infrastructure/trips/trip-settings";
import { requireRole } from "@/lib/auth/require-role";

import { ChoferWorkspace } from "./chofer-workspace";
import { ChoferLoadingSkeleton } from "./loading";

export const metadata: Metadata = { title: "Mis embarcaciones · Chofer" };

async function ChoferContent() {
  const user = await requireRole("DRIVER");
  const listMyVessels = createListMyVessels(new PrismaDriverVesselsReader(prisma));
  const listDriverTodayTrips = createListDriverTodayTrips(
    new PrismaDriverTodayTripsReader(prisma),
    systemClock,
  );

  const [vessels, todaySummary, crossingMinutes, maxTripMinutes] = await Promise.all([
    listMyVessels(user.id),
    listDriverTodayTrips(user.id),
    getCrossingMinutes(),
    getMaxTripMinutes(),
  ]);

  const driverName = extractFirstName(user.fullName) ?? user.fullName;

  return (
    <ChoferWorkspace
      driverName={driverName}
      initialVessels={vessels.map(toDriverVesselView)}
      initialTodayTrips={toDriverTodayTripsView(todaySummary)}
      crossingMinutes={crossingMinutes}
      maxTripMinutes={maxTripMinutes}
      serverNowIso={systemClock.now().toISOString()}
    />
  );
}

export default function ChoferPage() {
  return (
    <Suspense fallback={<ChoferLoadingSkeleton />}>
      <ChoferContent />
    </Suspense>
  );
}
