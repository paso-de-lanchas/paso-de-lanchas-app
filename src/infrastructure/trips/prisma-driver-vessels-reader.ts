import type { DriverVessel, DriverVesselsReader } from "@/application/trips/ports";
import type { DepartureStatus } from "@/domain/departures/departure-state";
import type { VesselKind, VesselStatus } from "@/domain/fleet/vessel";
import type { PrismaClient } from "@/generated/prisma/client";

const ACTIVE_STATUSES: DepartureStatus[] = ["QUEUED", "BOARDING", "BOARDING_CLOSED", "IN_TRANSIT"];

export class PrismaDriverVesselsReader implements DriverVesselsReader {
  constructor(private readonly prisma: PrismaClient) {}

  async listVesselsOfDriver(driverId: string): Promise<DriverVessel[]> {
    const assignments = await this.prisma.vesselDriver.findMany({
      where: { driverId, unassignedAt: null },
      orderBy: { assignedAt: "asc" },
      select: {
        vessel: {
          select: {
            id: true,
            code: true,
            name: true,
            kind: true,
            color: true,
            passengerCapacity: true,
            status: true,
          },
        },
      },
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
        queuePosition: true,
        occupiedSeats: true,
        passengerCapacity: true,
        departedAt: true,
        originDock: { select: { code: true, name: true } },
        destinationDock: { select: { code: true, name: true } },
        vehicleCapacity: {
          orderBy: { vehicleTypeId: "asc" },
          select: {
            vehicleTypeId: true,
            capacity: true,
            occupied: true,
            vehicleType: { select: { name: true } },
          },
        },
      },
    });
    const byVessel = new Map(departures.map((d) => [d.vesselId, d]));

    return assignments.map(({ vessel }) => {
      const d = byVessel.get(vessel.id);
      return {
        vesselId: vessel.id,
        code: vessel.code,
        name: vessel.name,
        kind: vessel.kind as VesselKind,
        color: vessel.color,
        passengerCapacity: vessel.passengerCapacity,
        status: vessel.status as VesselStatus,
        departure: d
          ? {
              id: d.id,
              status: d.status as DepartureStatus,
              queuePosition: d.queuePosition,
              originDockCode: d.originDock.code,
              originDockName: d.originDock.name,
              destinationDockCode: d.destinationDock.code,
              destinationDockName: d.destinationDock.name,
              occupiedSeats: d.occupiedSeats,
              passengerCapacity: d.passengerCapacity,
              departedAt: d.departedAt,
              vehicleCapacities: d.vehicleCapacity.map((vc) => ({
                vehicleTypeId: vc.vehicleTypeId,
                vehicleTypeName: vc.vehicleType.name,
                capacity: vc.capacity,
                occupied: vc.occupied,
              })),
            }
          : null,
      };
    });
  }
}
