import { ChevronLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { systemClock } from "@/application/shared/ports";
import {
  createListActiveVehicleTypes,
  createListMyVehicles,
} from "@/application/vehicles/list-my-vehicles";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { PrismaVehicleFareProvider } from "@/infrastructure/vehicles/prisma-vehicle-fare-provider";
import { PrismaVehicleRepository } from "@/infrastructure/vehicles/prisma-vehicle-repository";
import { requireRole } from "@/lib/auth/require-role";

import { type VehicleCardView, VehiclesGallery } from "./vehicles-gallery";

export const metadata: Metadata = { title: "Mis vehículos" };

function VehiclesLoadingFallback() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-4 pt-[max(env(safe-area-inset-top),1rem)] pb-6">
      <SkeletonRegion label="Cargando tus vehículos…" className="flex flex-col gap-3.5">
        <div className="flex items-center gap-2.5">
          <Skeleton className="size-11 shrink-0 rounded-full" />
          <Skeleton className="h-7 w-40" />
        </div>
        <Skeleton className="h-4 w-full" />
        <div className="border-line flex items-center gap-3 rounded-2xl border bg-white p-3.5">
          <Skeleton className="size-12 shrink-0 rounded-xl" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-3.5 w-32" />
          </div>
          <Skeleton className="size-11 shrink-0 rounded-[10px]" />
        </div>
        <div className="border-line flex items-center gap-3 rounded-2xl border bg-white p-3.5">
          <Skeleton className="size-12 shrink-0 rounded-xl" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-3.5 w-28" />
          </div>
          <Skeleton className="size-11 shrink-0 rounded-[10px]" />
        </div>
        <Skeleton className="h-[54px] w-full rounded-[14px]" />
      </SkeletonRegion>
    </main>
  );
}

async function PassengerVehiclesContent() {
  const sessionUser = await requireRole("PASSENGER");
  const vehicleRepo = new PrismaVehicleRepository();
  const fareProvider = new PrismaVehicleFareProvider();

  const listMyVehicles = createListMyVehicles({
    vehicles: vehicleRepo,
    fares: fareProvider,
    clock: systemClock,
  });
  const listActiveTypes = createListActiveVehicleTypes({ vehicles: vehicleRepo });

  const [vehicles, vehicleTypes] = await Promise.all([
    listMyVehicles(sessionUser.id),
    listActiveTypes(),
  ]);

  const vehicleViews: VehicleCardView[] = vehicles.map((vehicle) => ({
    id: vehicle.id,
    vehicleTypeName: vehicle.vehicleTypeName,
    brand: vehicle.brand,
    model: vehicle.model,
    color: vehicle.color,
    plate: vehicle.plate,
    formattedFare: vehicle.formattedFare,
    hasPhoto: Boolean(vehicle.photoUrl),
  }));

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-4 pt-[max(env(safe-area-inset-top),1rem)] pb-6">
      <header className="flex items-center gap-2.5">
        <Link
          href="/pasajero"
          aria-label="Volver al inicio"
          className="pressable border-line text-ink hover:border-brand/40 focus-visible:ring-brand-accent/40 flex size-11 shrink-0 cursor-pointer touch-manipulation items-center justify-center rounded-full border bg-white outline-none focus-visible:ring-4"
        >
          <ChevronLeft className="size-5" aria-hidden="true" />
        </Link>
        <h1 className="font-heading text-brand text-[22px] leading-tight font-bold tracking-[-0.02em]">
          Mis vehículos
        </h1>
      </header>

      <VehiclesGallery vehicles={vehicleViews} vehicleTypes={vehicleTypes} />
    </main>
  );
}

export default function PassengerVehiclesPage() {
  return (
    <Suspense fallback={<VehiclesLoadingFallback />}>
      <PassengerVehiclesContent />
    </Suspense>
  );
}
