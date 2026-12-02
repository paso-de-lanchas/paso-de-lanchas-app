import type { Metadata } from "next";
import { Suspense } from "react";

import { createListMyVessels } from "@/application/trips/list-my-vessels";
import { LogoutButton } from "@/components/logout-button";
import { SkeletonHeader, SkeletonList, SkeletonRegion } from "@/components/ui/skeleton";
import { prisma } from "@/infrastructure/db/prisma";
import { PrismaDriverVesselsReader } from "@/infrastructure/trips/prisma-driver-vessels-reader";
import { requireRole } from "@/lib/auth/require-role";

import { startTripAction, finishTripAction } from "./actions";
import { TripActionButton } from "./trip-action-button";
import { TripTracker } from "./trip-tracker";

export const metadata: Metadata = { title: "Chofer" };

const STATUS_LABEL: Record<string, string> = {
  QUEUED: "En fila",
  BOARDING: "Abordando",
  BOARDING_CLOSED: "Abordaje cerrado",
  IN_TRANSIT: "En tránsito",
};

async function ChoferContent() {
  const user = await requireRole("DRIVER");
  const listMyVessels = createListMyVessels(new PrismaDriverVesselsReader(prisma));
  const vessels = await listMyVessels(user.id);

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="font-heading text-ink text-2xl font-bold">Chofer</h1>
          <p className="text-ink text-sm font-medium">Hola, {user.fullName}</p>
        </div>
        <LogoutButton />
      </header>

      {vessels.length === 0 && (
        <p className="text-ink-muted text-sm">No tienes embarcaciones asignadas.</p>
      )}

      {vessels.map((vessel) => (
        <section
          key={vessel.vesselId}
          aria-label={vessel.name}
          className="border-line space-y-3 rounded-2xl border bg-white p-4"
        >
          <div>
            <h2 className="font-heading text-brand text-lg font-bold">{vessel.name}</h2>
            <p className="text-ink-muted text-xs">{vessel.code}</p>
          </div>

          {vessel.departure ? (
            <>
              <p className="text-ink text-sm">
                <strong>{STATUS_LABEL[vessel.departure.status]}</strong> ·{" "}
                {vessel.departure.originDockName} → {vessel.departure.destinationDockName}
              </p>
              <p className="text-ink-muted text-sm">
                Ocupación: {vessel.departure.occupiedSeats} de {vessel.departure.passengerCapacity}{" "}
                ({vessel.availableSeats} libres)
              </p>

              {vessel.canStart && (
                <TripActionButton
                  departureId={vessel.departure.id}
                  action={startTripAction}
                  label="Iniciar viaje"
                  pendingLabel="Iniciando…"
                />
              )}
              {vessel.canFinish && (
                <>
                  <TripTracker departureId={vessel.departure.id} />
                  <TripActionButton
                    departureId={vessel.departure.id}
                    action={finishTripAction}
                    label="Terminar viaje"
                    pendingLabel="Terminando…"
                    variant="outline"
                    confirmMessage="¿Terminar el viaje? Se dejará de compartir tu ubicación y se creará la salida de regreso."
                  />
                </>
              )}
            </>
          ) : (
            <p className="text-ink-muted text-sm">Sin salida programada.</p>
          )}
        </section>
      ))}
    </main>
  );
}

export default function ChoferPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 py-6">
          <SkeletonRegion label="Cargando embarcaciones…" className="space-y-6">
            <SkeletonHeader showBack={false} />
            <SkeletonList count={2} lines={2} hasAction />
          </SkeletonRegion>
        </main>
      }
    >
      <ChoferContent />
    </Suspense>
  );
}
