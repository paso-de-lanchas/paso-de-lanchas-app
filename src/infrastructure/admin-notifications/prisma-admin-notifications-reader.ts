import type {
  AdminNotificationsReader,
  PendingArrivalRecord,
  PendingServiceRequestRecord,
  PendingTripStartRecord,
} from "@/application/admin-notifications/ports";
import type { PrismaClient } from "@/generated/prisma/client";
import { prisma } from "@/infrastructure/db/prisma";

export class PrismaAdminNotificationsReader implements AdminNotificationsReader {
  constructor(private readonly db: PrismaClient = prisma) {}

  async listPendingArrivals(dockId: string): Promise<PendingArrivalRecord[]> {
    const rows = await this.db.departure.findMany({
      where: {
        originDockId: dockId,
        status: "QUEUED",
        arrivalConfirmedAt: null,
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        vesselKind: true,
        returnOfId: true,
        createdAt: true,
        vessel: { select: { code: true, name: true } },
        driver: { select: { fullName: true } },
        destinationDock: { select: { name: true } },
      },
    });

    return rows.map((row) => ({
      departureId: row.id,
      vesselCode: row.vessel.code,
      vesselName: row.vessel.name,
      vesselKind: row.vesselKind,
      driverName: row.driver?.fullName ?? null,
      destinationDockName: row.destinationDock.name,
      isReturn: Boolean(row.returnOfId),
      createdAt: row.createdAt,
    }));
  }

  async listPendingTripStarts(dockId: string): Promise<PendingTripStartRecord[]> {
    const rows = await this.db.departure.findMany({
      where: {
        originDockId: dockId,
        status: { in: ["BOARDING", "BOARDING_CLOSED"] },
        startRequestedAt: { not: null },
      },
      orderBy: [{ startRequestedAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        vesselKind: true,
        occupiedSeats: true,
        passengerCapacity: true,
        startRequestedAt: true,
        vessel: { select: { code: true, name: true } },
        driver: { select: { fullName: true } },
        startRequestedBy: { select: { fullName: true } },
      },
    });

    return rows.map((row) => ({
      departureId: row.id,
      vesselCode: row.vessel.code,
      vesselName: row.vessel.name,
      vesselKind: row.vesselKind,
      driverName: row.startRequestedBy?.fullName ?? row.driver?.fullName ?? null,
      occupiedSeats: row.occupiedSeats,
      passengerCapacity: row.passengerCapacity,
      requestedAt: row.startRequestedAt!,
    }));
  }

  async listPendingServiceRequests(dockId: string): Promise<PendingServiceRequestRecord[]> {
    const rows = await this.db.dockServiceRequest.findMany({
      where: {
        targetDockId: dockId,
        status: "PENDING",
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        kind: true,
        reason: true,
        createdAt: true,
        requestingDock: { select: { name: true } },
        requestedBy: { select: { fullName: true } },
      },
    });

    return rows.map((row) => ({
      requestId: row.id,
      kind: row.kind,
      reason: row.reason,
      requestingDockName: row.requestingDock.name,
      requestedByName: row.requestedBy.fullName,
      createdAt: row.createdAt,
    }));
  }
}
