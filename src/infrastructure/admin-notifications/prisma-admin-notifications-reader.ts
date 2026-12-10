import type {
  AdminNotificationsReader,
  PendingArrivalRecord,
  PendingQueueExitRecord,
  PendingSeatReleaseRecord,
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

  async listPendingSeatReleases(dockId: string): Promise<PendingSeatReleaseRecord[]> {
    const rows = await this.db.departure.findMany({
      where: {
        originDockId: dockId,
        vesselKind: "BOAT",
        status: "BOARDING_CLOSED",
        seatReleaseRequestedAt: { not: null },
      },
      orderBy: [{ seatReleaseRequestedAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        vesselKind: true,
        occupiedSeats: true,
        passengerCapacity: true,
        seatReleaseRequestedAt: true,
        vessel: { select: { code: true, name: true } },
        driver: { select: { fullName: true } },
        seatReleaseRequestedBy: { select: { fullName: true } },
      },
    });

    return rows.map((row) => ({
      departureId: row.id,
      vesselCode: row.vessel.code,
      vesselName: row.vessel.name,
      vesselKind: row.vesselKind,
      driverName: row.seatReleaseRequestedBy?.fullName ?? row.driver?.fullName ?? null,
      occupiedSeats: row.occupiedSeats,
      passengerCapacity: row.passengerCapacity,
      requestedAt: row.seatReleaseRequestedAt!,
    }));
  }

  async listPendingQueueExits(dockId: string): Promise<PendingQueueExitRecord[]> {
    const rows = await this.db.departure.findMany({
      where: {
        originDockId: dockId,
        status: "QUEUED",
        arrivalConfirmedAt: { not: null },
        queueExitRequestedAt: { not: null },
      },
      orderBy: [{ queueExitRequestedAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        vesselKind: true,
        queuePosition: true,
        queueExitRequestedAt: true,
        vessel: { select: { code: true, name: true } },
        driver: { select: { fullName: true } },
        queueExitRequestedBy: { select: { fullName: true } },
        _count: {
          select: {
            boardings: { where: { status: "BOARDED" } },
          },
        },
      },
    });

    return rows.map((row) => ({
      departureId: row.id,
      vesselCode: row.vessel.code,
      vesselName: row.vessel.name,
      vesselKind: row.vesselKind,
      driverName: row.queueExitRequestedBy?.fullName ?? row.driver?.fullName ?? null,
      queuePosition: row.queuePosition,
      reservedSeatsCount: row._count.boardings,
      requestedAt: row.queueExitRequestedAt!,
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
