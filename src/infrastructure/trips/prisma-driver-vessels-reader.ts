import type { DriverVessel, DriverVesselsReader } from "@/application/trips/ports";
import type { DepartureStatus } from "@/domain/departures/departure-state";
import { vehicleSpaceLabel } from "@/domain/fleet/vehicle-space";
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
        activeSince: true,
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

    // Quién más tiene alguna de estas embarcaciones "en uso" actualmente.
    const otherActiveAssignments = await this.prisma.vesselDriver.findMany({
      where: {
        vesselId: { in: vesselIds },
        driverId: { not: driverId },
        unassignedAt: null,
        activeSince: { not: null },
      },
      select: {
        vesselId: true,
        driver: { select: { fullName: true } },
      },
    });
    const otherUserByVessel = new Map(
      otherActiveAssignments.map((row) => [row.vesselId, row.driver.fullName]),
    );

    // Dos consultas en vez de una relación anidada, para no depender del nombre de la
    // relación inversa en Vessel. departures_one_active_per_vessel garantiza una por lancha.
    const departures = await this.prisma.departure.findMany({
      where: { vesselId: { in: vesselIds }, status: { in: ACTIVE_STATUSES } },
      select: {
        id: true,
        vesselId: true,
        vesselKind: true,
        originDockId: true,
        destinationDockId: true,
        status: true,
        queuePosition: true,
        occupiedSeats: true,
        passengerCapacity: true,
        arrivalConfirmedAt: true,
        startRequestedAt: true,
        seatReleaseRequestedAt: true,
        queueExitRequestedAt: true,
        departedAt: true,
        originDock: { select: { code: true, name: true } },
        destinationDock: { select: { code: true, name: true } },
        vehicleCapacity: {
          orderBy: { space: "asc" },
          select: {
            space: true,
            capacity: true,
            occupied: true,
          },
        },
      },
    });

    // Total en fila por (muelle, tipo) para las salidas QUEUED.
    const queuedPairs = departures.filter((d) => d.status === "QUEUED");
    const queueTotals = new Map<string, number>();
    if (queuedPairs.length > 0) {
      await Promise.all(
        queuedPairs.map(async (d) => {
          const key = `${d.originDockId}:${d.vesselKind}`;
          if (queueTotals.has(key)) return;
          const count = await this.prisma.departure.count({
            where: {
              originDockId: d.originDockId,
              vesselKind: d.vesselKind,
              status: "QUEUED",
            },
          });
          queueTotals.set(key, count);
        }),
      );
    }

    // Último motivo de rechazo de solicitud de salida (si fue rechazada y no se volvió a solicitar).
    const boardingWithoutRequest = departures.filter(
      (d) =>
        (d.status === "BOARDING" || d.status === "BOARDING_CLOSED") && d.startRequestedAt === null,
    );
    const rejectionReasonByDep = new Map<string, string | null>();
    if (boardingWithoutRequest.length > 0) {
      await Promise.all(
        boardingWithoutRequest.map(async (d) => {
          const lastEvent = await this.prisma.auditLog.findFirst({
            where: {
              entity: "departures",
              entityId: d.id,
              action: {
                in: ["TRIP_START_REJECTED", "TRIP_START_REQUESTED", "TRIP_START_REQUEST_CANCELLED"],
              },
            },
            orderBy: { createdAt: "desc" },
            select: { action: true, details: true },
          });
          if (
            lastEvent?.action === "TRIP_START_REJECTED" &&
            lastEvent.details &&
            typeof lastEvent.details === "object" &&
            !Array.isArray(lastEvent.details)
          ) {
            const reason = (lastEvent.details as Record<string, unknown>).reason;
            rejectionReasonByDep.set(d.id, typeof reason === "string" ? reason : null);
          } else {
            rejectionReasonByDep.set(d.id, null);
          }
        }),
      );
    }

    // Último motivo de rechazo de aviso de asiento libre (si fue rechazado y no se volvió a avisar).
    const closedBoatsWithoutSeatRelease = departures.filter(
      (d) =>
        d.vesselKind === "BOAT" &&
        d.status === "BOARDING_CLOSED" &&
        d.seatReleaseRequestedAt === null,
    );
    const seatReleaseRejectionByDep = new Map<string, string | null>();
    if (closedBoatsWithoutSeatRelease.length > 0) {
      await Promise.all(
        closedBoatsWithoutSeatRelease.map(async (d) => {
          const lastEvent = await this.prisma.auditLog.findFirst({
            where: {
              entity: "departures",
              entityId: d.id,
              action: {
                in: [
                  "SEAT_RELEASE_REJECTED",
                  "SEAT_RELEASE_REQUESTED",
                  "SEAT_RELEASE_REQUEST_CANCELLED",
                  "SEAT_RELEASE_CONFIRMED",
                ],
              },
            },
            orderBy: { createdAt: "desc" },
            select: { action: true, details: true },
          });
          if (
            lastEvent?.action === "SEAT_RELEASE_REJECTED" &&
            lastEvent.details &&
            typeof lastEvent.details === "object" &&
            !Array.isArray(lastEvent.details)
          ) {
            const reason = (lastEvent.details as Record<string, unknown>).reason;
            seatReleaseRejectionByDep.set(d.id, typeof reason === "string" ? reason : null);
          } else {
            seatReleaseRejectionByDep.set(d.id, null);
          }
        }),
      );
    }

    // Último motivo de rechazo de solicitud de salir de la fila (si fue rechazada y no se volvió a solicitar).
    const confirmedQueuedWithoutExitReq = departures.filter(
      (d) =>
        d.status === "QUEUED" && d.arrivalConfirmedAt !== null && d.queueExitRequestedAt === null,
    );
    const queueExitRejectionByDep = new Map<string, string | null>();
    if (confirmedQueuedWithoutExitReq.length > 0) {
      await Promise.all(
        confirmedQueuedWithoutExitReq.map(async (d) => {
          const lastEvent = await this.prisma.auditLog.findFirst({
            where: {
              entity: "departures",
              entityId: d.id,
              action: {
                in: [
                  "QUEUE_EXIT_REJECTED",
                  "QUEUE_EXIT_REQUESTED",
                  "QUEUE_EXIT_REQUEST_CANCELLED",
                  "QUEUE_EXIT_CONFIRMED",
                ],
              },
            },
            orderBy: { createdAt: "desc" },
            select: { action: true, details: true },
          });
          if (
            lastEvent?.action === "QUEUE_EXIT_REJECTED" &&
            lastEvent.details &&
            typeof lastEvent.details === "object" &&
            !Array.isArray(lastEvent.details)
          ) {
            const reason = (lastEvent.details as Record<string, unknown>).reason;
            queueExitRejectionByDep.set(d.id, typeof reason === "string" ? reason : null);
          } else {
            queueExitRejectionByDep.set(d.id, null);
          }
        }),
      );
    }

    const byVessel = new Map(departures.map((d) => [d.vesselId, d]));

    // Para embarcaciones sin salida activa, verificar si su salida más reciente fue CANCELLED.
    const idleVesselIds = vesselIds.filter((id) => !byVessel.has(id));
    const lastCancelledByVessel = new Map<
      string,
      { originDockName: string; cancelReason: string } | null
    >();
    if (idleVesselIds.length > 0) {
      await Promise.all(
        idleVesselIds.map(async (vesselId) => {
          const latest = await this.prisma.departure.findFirst({
            where: { vesselId },
            orderBy: { createdAt: "desc" },
            select: {
              status: true,
              cancelReason: true,
              originDock: { select: { name: true } },
            },
          });
          if (
            latest &&
            latest.status === "CANCELLED" &&
            latest.cancelReason &&
            latest.cancelReason.trim().length > 0
          ) {
            lastCancelledByVessel.set(vesselId, {
              originDockName: latest.originDock.name,
              cancelReason: latest.cancelReason.trim(),
            });
          } else {
            lastCancelledByVessel.set(vesselId, null);
          }
        }),
      );
    }

    const mapped: DriverVessel[] = assignments.map(({ activeSince, vessel }) => {
      const d = byVessel.get(vessel.id);
      const inUseByMe = activeSince !== null;
      return {
        vesselId: vessel.id,
        code: vessel.code,
        name: vessel.name,
        kind: vessel.kind as VesselKind,
        color: vessel.color,
        passengerCapacity: vessel.passengerCapacity,
        status: vessel.status as VesselStatus,
        inUseByMe,
        inUseByOtherName: inUseByMe ? null : (otherUserByVessel.get(vessel.id) ?? null),
        lastCancelledDeparture: d ? null : (lastCancelledByVessel.get(vessel.id) ?? null),
        departure: d
          ? {
              id: d.id,
              status: d.status as DepartureStatus,
              queuePosition: d.queuePosition,
              queueTotal:
                d.status === "QUEUED"
                  ? (queueTotals.get(`${d.originDockId}:${d.vesselKind}`) ?? null)
                  : null,
              originDockId: d.originDockId,
              originDockCode: d.originDock.code,
              originDockName: d.originDock.name,
              destinationDockId: d.destinationDockId,
              destinationDockCode: d.destinationDock.code,
              destinationDockName: d.destinationDock.name,
              occupiedSeats: d.occupiedSeats,
              passengerCapacity: d.passengerCapacity,
              arrivalConfirmedAt: d.arrivalConfirmedAt,
              startRequestedAt: d.startRequestedAt,
              lastStartRejectionReason: rejectionReasonByDep.get(d.id) ?? null,
              seatReleaseRequestedAt: d.seatReleaseRequestedAt,
              lastSeatReleaseRejectionReason: seatReleaseRejectionByDep.get(d.id) ?? null,
              queueExitRequestedAt: d.queueExitRequestedAt,
              lastQueueExitRejectionReason: queueExitRejectionByDep.get(d.id) ?? null,
              departedAt: d.departedAt,
              vehicleCapacities: d.vehicleCapacity.map((vc) => ({
                space: vc.space,
                label: vehicleSpaceLabel(vc.space),
                capacity: vc.capacity,
                occupied: vc.occupied,
              })),
            }
          : null,
      };
    });

    // La embarcación en uso por el chofer siempre aparece primero.
    return mapped.sort((a, b) => Number(Boolean(b.inUseByMe)) - Number(Boolean(a.inUseByMe)));
  }
}
