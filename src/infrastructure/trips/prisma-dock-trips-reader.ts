import type { PrismaClient } from "@/generated/prisma/client";
import type { DepartureStatus } from "@/domain/departures/departure-state";
import type { VesselKind } from "@/domain/fleet/vessel";
import type { DockTrip, DockTripsReader } from "@/application/trips/ports";

export class PrismaDockTripsReader implements DockTripsReader {
  constructor(private readonly prisma: PrismaClient) {}

  async listActiveTripsByDock(dockId: string): Promise<DockTrip[]> {
    const rows = await this.prisma.departure.findMany({
      where: {
        OR: [
          { originDockId: dockId, status: { in: ["BOARDING", "BOARDING_CLOSED", "IN_TRANSIT"] } },
          { destinationDockId: dockId, status: "IN_TRANSIT" },
        ],
      },
      orderBy: [{ departedAt: "desc" }, { createdAt: "desc" }],
      select: {
        id: true,
        vesselKind: true,
        status: true,
        occupiedSeats: true,
        passengerCapacity: true,
        startRequestedAt: true,
        departedAt: true,
        vessel: { select: { code: true, name: true } },
        originDock: { select: { name: true } },
        destinationDock: { select: { name: true } },
      },
    });
    return rows.map((row) => ({
      id: row.id,
      vesselCode: row.vessel.code,
      vesselName: row.vessel.name,
      vesselKind: row.vesselKind as VesselKind,
      status: row.status as DepartureStatus,
      originDockName: row.originDock.name,
      destinationDockName: row.destinationDock.name,
      occupiedSeats: row.occupiedSeats,
      passengerCapacity: row.passengerCapacity,
      startRequestedAt: row.startRequestedAt,
      departedAt: row.departedAt,
    }));
  }
}
