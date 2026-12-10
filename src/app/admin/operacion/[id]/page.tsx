import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";

import { createListDepartureBoardings } from "@/application/departures/list-departure-boardings";
import { SkeletonHeader, SkeletonRegion, SkeletonTable } from "@/components/ui/skeleton";
import { canOperateKind } from "@/domain/auth/staff-area";
import { prisma } from "@/infrastructure/db/prisma";
import { PrismaDepartureRepository } from "@/infrastructure/departures/prisma-departure-repository";
import { getCurrentStaffPost } from "@/lib/auth/auth";
import { requireRole } from "@/lib/auth/require-role";

import { DepartureDetailClient } from "./detail-client";

const idSchema = z.string().uuid();

async function DepartureDetailContent({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ cancelar?: string }>;
}) {
  const user = await requireRole("ADMIN");
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const initialCancelOpen = query.cancelar === "1";
  const parsedId = idSchema.safeParse(id);
  if (!parsedId.success) {
    notFound();
  }

  const post = await getCurrentStaffPost(user.id);
  const actorDockId = post.dockId;

  const repo = new PrismaDepartureRepository(prisma);
  const departure = await repo.findDepartureById(parsedId.data);
  if (!departure) {
    notFound();
  }

  if (
    (actorDockId && actorDockId !== departure.originDockId) ||
    !canOperateKind(post.area, departure.vesselKind)
  ) {
    notFound();
  }

  const [docks, boardings, meta] = await Promise.all([
    repo.listDocks(),
    createListDepartureBoardings(repo)({
      departureId: departure.id,
      actorDockId,
    }),
    prisma.departure.findUnique({
      where: { id: departure.id },
      select: {
        vessel: { select: { name: true, code: true, kind: true } },
        driver: { select: { fullName: true } },
      },
    }),
  ]);

  const dockMap = new Map(docks.map((d) => [d.id, d.name]));

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <DepartureDetailClient
        departure={{
          id: departure.id,
          vesselName: meta?.vessel.name ?? "Embarcación",
          vesselCode: meta?.vessel.code ?? "",
          vesselKind: meta?.vessel.kind ?? "BOAT",
          driverName: meta?.driver?.fullName ?? null,
          originDockName: dockMap.get(departure.originDockId) ?? departure.originDockId,
          destinationDockName:
            dockMap.get(departure.destinationDockId) ?? departure.destinationDockId,
          status: departure.status,
          passengerCapacity: departure.passengerCapacity,
          occupiedSeats: departure.occupiedSeats,
          boardingStartedAt: departure.boardingStartedAt
            ? departure.boardingStartedAt.toISOString()
            : null,
          cancelReason: departure.cancelReason ?? null,
        }}
        boardings={boardings}
        initialCancelOpen={initialCancelOpen}
      />
    </main>
  );
}

export default function AdminDepartureDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ cancelar?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
          <SkeletonRegion label="Cargando lista de pasajeros…" className="space-y-5">
            <SkeletonHeader />
            <SkeletonTable rows={6} cols={6} />
          </SkeletonRegion>
        </main>
      }
    >
      <DepartureDetailContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
