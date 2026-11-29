import type { PrismaClient } from "@/generated/prisma/client";
import type { DepartureStatus } from "@/domain/departures/departure-state";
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
      orderBy: [{ departedAt: "asc" }, { createdAt: "asc" }],
      select: {
        id: true,
        status: true,
        occupiedSeats: true,
        passengerCapacity: true,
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
      status: row.status as DepartureStatus,
      originDockName: row.originDock.name,
      destinationDockName: row.destinationDock.name,
      occupiedSeats: row.occupiedSeats,
      passengerCapacity: row.passengerCapacity,
      departedAt: row.departedAt,
    }));
  }
}
