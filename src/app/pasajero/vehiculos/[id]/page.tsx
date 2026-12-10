import { ChevronLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";

import { systemClock } from "@/application/shared/ports";
import {
  createGetMyVehicle,
  createListActiveVehicleTypes,
} from "@/application/vehicles/list-my-vehicles";
import { Skeleton, SkeletonForm, SkeletonRegion } from "@/components/ui/skeleton";
import { DomainError } from "@/domain/shared/domain-error";
import { PrismaVehicleFareProvider } from "@/infrastructure/vehicles/prisma-vehicle-fare-provider";
import { PrismaVehicleRepository } from "@/infrastructure/vehicles/prisma-vehicle-repository";
import { requireRole } from "@/lib/auth/require-role";

import { VehicleForm } from "../vehicle-form";
import { DeleteVehicleForm } from "./delete-vehicle-form";

export const metadata: Metadata = { title: "Editar vehículo" };

interface EditVehiclePageProps {
  params: Promise<{ id: string }>;
}

async function EditVehicleContent({ params }: EditVehiclePageProps) {
  const sessionUser = await requireRole("PASSENGER");
  const { id } = await params;

  const parsedId = z.uuid().safeParse(id);
  if (!parsedId.success) {
    notFound();
  }

  const vehicleRepo = new PrismaVehicleRepository();
  const fareProvider = new PrismaVehicleFareProvider();

  const getMyVehicle = createGetMyVehicle({
    vehicles: vehicleRepo,
    fares: fareProvider,
    clock: systemClock,
  });
  const listActiveTypes = createListActiveVehicleTypes({ vehicles: vehicleRepo });

  let vehicle;
  try {
    vehicle = await getMyVehicle(sessionUser.id, parsedId.data);
  } catch (error) {
    if (error instanceof DomainError && error.code === "VEHICLE_NOT_FOUND") {
      notFound();
    }
    throw error;
  }

  const vehicleTypes = await listActiveTypes();

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-4 pt-[max(env(safe-area-inset-top),1rem)] pb-6">
      <header className="flex items-center gap-2.5">
        <Link
          href="/pasajero/vehiculos"
          aria-label="Volver a Mis vehículos"
          className="pressable border-line text-ink hover:border-brand/40 focus-visible:ring-brand-accent/40 flex size-11 shrink-0 cursor-pointer touch-manipulation items-center justify-center rounded-full border bg-white outline-none focus-visible:ring-4"
        >
          <ChevronLeft className="size-5" aria-hidden="true" />
        </Link>
        <div className="min-w-0">
          <h1 className="font-heading text-brand text-[22px] leading-tight font-bold tracking-[-0.02em]">
            Editar vehículo
          </h1>
          <p className="text-ink-muted text-xs tabular-nums">
            Tarifa vigente para {vehicle.vehicleTypeName}:{" "}
            <span className="text-brand-accent font-bold">
              {vehicle.formattedFare ?? "Pendiente de configurar"}
            </span>
          </p>
        </div>
      </header>

      <VehicleForm
        mode="edit"
        vehicleId={vehicle.id}
        vehicleTypes={vehicleTypes}
        initialValues={{
          vehicleTypeId: String(vehicle.vehicleTypeId),
          brand: vehicle.brand,
          model: vehicle.model,
          color: vehicle.color,
          plate: vehicle.plate ?? "",
          hasPhoto: Boolean(vehicle.photoUrl),
        }}
      />

      <DeleteVehicleForm
        vehicleId={vehicle.id}
        plate={vehicle.plate}
        label={`${vehicle.brand} ${vehicle.model}`}
      />
    </main>
  );
}

export default function EditVehiclePage(props: EditVehiclePageProps) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-4 pt-[max(env(safe-area-inset-top),1rem)] pb-6">
          <SkeletonRegion label="Cargando vehículo…" className="flex flex-col gap-4">
            <div className="flex items-center gap-2.5">
              <Skeleton className="size-11 shrink-0 rounded-full" />
              <Skeleton className="h-7 w-40" />
            </div>
            <SkeletonForm fields={4} />
          </SkeletonRegion>
        </main>
      }
    >
      <EditVehicleContent {...props} />
    </Suspense>
  );
}
