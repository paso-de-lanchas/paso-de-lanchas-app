import type { PrismaClient } from "@/generated/prisma/client";
import type { DepartureStatus } from "@/domain/departures/departure-state";
import type { DriverVessel, DriverVesselsReader } from "@/application/trips/ports";

const ACTIVE_STATUSES: DepartureStatus[] = ["QUEUED", "BOARDING", "BOARDING_CLOSED", "IN_TRANSIT"];

export class PrismaDriverVesselsReader implements DriverVesselsReader {
  constructor(private readonly prisma: PrismaClient) {}

  async listVesselsOfDriver(driverId: string): Promise<DriverVessel[]> {
    const assignments = await this.prisma.vesselDriver.findMany({
      where: { driverId, unassignedAt: null },
      orderBy: { assignedAt: "asc" },
      select: { vessel: { select: { id: true, code: true, name: true } } },
    });
    const vesselIds = assignments.map((a) => a.vessel.id);
    if (vesselIds.length === 0) return [];

    // Dos consultas en vez de una relación anidada, para no depender del nombre de la
    // relación inversa en Vessel. departures_one_active_per_vessel garantiza una por lancha.
    const departures = await this.prisma.departure.findMany({
      where: { vesselId: { in: vesselIds }, status: { in: ACTIVE_STATUSES } },
      select: {
        id: true,
        vesselId: true,
        status: true,
        occupiedSeats: true,
        passengerCapacity: true,
        departedAt: true,
        originDock: { select: { name: true } },
        destinationDock: { select: { name: true } },
      },
    });
    const byVessel = new Map(departures.map((d) => [d.vesselId, d]));

    return assignments.map(({ vessel }) => {
      const d = byVessel.get(vessel.id);
      return {
        vesselId: vessel.id,
        code: vessel.code,
        name: vessel.name,
        departure: d
          ? {
              id: d.id,
              status: d.status as DepartureStatus,
              originDockName: d.originDock.name,
              destinationDockName: d.destinationDock.name,
              occupiedSeats: d.occupiedSeats,
              passengerCapacity: d.passengerCapacity,
              departedAt: d.departedAt,
            }
          : null,
      };
    });
  }
}
