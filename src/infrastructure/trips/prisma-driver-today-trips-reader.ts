import type { DriverTodayTrip, DriverTodayTripsReader } from "@/application/trips/ports";
import type { VesselKind } from "@/domain/fleet/vessel";
import type { PrismaClient } from "@/generated/prisma/client";

const MAX_TODAY_TRIPS = 50;

export class PrismaDriverTodayTripsReader implements DriverTodayTripsReader {
  constructor(private readonly prisma: PrismaClient) {}

  async listFinishedTripsByDriverInRange(
    driverId: string,
    from: Date,
    to: Date,
  ): Promise<DriverTodayTrip[]> {
    const rows = await this.prisma.departure.findMany({
      where: {
        status: "FINISHED",
        departedAt: { not: null },
        arrivedAt: { gte: from, lt: to },
        OR: [{ driverId }, { startedById: driverId }, { finishedById: driverId }],
      },
      orderBy: { arrivedAt: "desc" },
      take: MAX_TODAY_TRIPS,
      select: {
        id: true,
        occupiedSeats: true,
        passengerCapacity: true,
        departedAt: true,
        arrivedAt: true,
        vessel: { select: { code: true, name: true, kind: true } },
        originDock: { select: { name: true } },
        destinationDock: { select: { name: true } },
      },
    });

    return rows
      .filter(
        (row): row is typeof row & { departedAt: Date; arrivedAt: Date } =>
          row.departedAt !== null && row.arrivedAt !== null,
      )
      .map((row) => ({
        id: row.id,
        vesselCode: row.vessel.code,
        vesselName: row.vessel.name,
        vesselKind: row.vessel.kind as VesselKind,
        originDockName: row.originDock.name,
        destinationDockName: row.destinationDock.name,
        occupiedSeats: row.occupiedSeats,
        passengerCapacity: row.passengerCapacity,
        departedAt: row.departedAt,
        arrivedAt: row.arrivedAt,
      }));
  }
}
