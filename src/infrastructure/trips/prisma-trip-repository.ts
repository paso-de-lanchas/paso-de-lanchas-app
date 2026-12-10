import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import type { DepartureStatus } from "@/domain/departures/departure-state";
import type { VesselKind } from "@/domain/fleet/vessel";
import { DomainError } from "@/domain/shared/domain-error";
import type { TripDeparture, TripRepository } from "@/application/trips/ports";

const tripSelect = {
  id: true,
  vesselId: true,
  vesselKind: true,
  driverId: true,
  originDockId: true,
  destinationDockId: true,
  status: true,
  occupiedSeats: true,
  passengerCapacity: true,
  arrivalConfirmedAt: true,
  startRequestedAt: true,
  startRequestedById: true,
  seatReleaseRequestedAt: true,
  seatReleaseRequestedById: true,
  queueExitRequestedAt: true,
  queueExitRequestedById: true,
  departedAt: true,
  arrivedAt: true,
} as const;

function toTripDeparture(row: {
  id: string;
  vesselId: string;
  vesselKind: string;
  driverId: string | null;
  originDockId: string;
  destinationDockId: string;
  status: string;
  occupiedSeats: number;
  passengerCapacity: number;
  arrivalConfirmedAt: Date | null;
  startRequestedAt: Date | null;
  startRequestedById: string | null;
  seatReleaseRequestedAt: Date | null;
  seatReleaseRequestedById: string | null;
  queueExitRequestedAt: Date | null;
  queueExitRequestedById: string | null;
  departedAt: Date | null;
  arrivedAt: Date | null;
}): TripDeparture {
  return {
    ...row,
    vesselKind: row.vesselKind as VesselKind,
    status: row.status as DepartureStatus,
  };
}

// Mismo candado que usa el repositorio de salidas de Pamela: serializa a quien opera el muelle.
async function lockDock(tx: Prisma.TransactionClient, dockId: string): Promise<void> {
  await tx.$executeRaw`SELECT id FROM docks WHERE id = ${dockId}::uuid FOR UPDATE`;
}

/** P2002 = violación de índice único (aquí: departures_one_trip_per_driver). */
function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

export class PrismaTripRepository implements TripRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async findDeparture(departureId: string): Promise<TripDeparture | null> {
    const row = await this.prisma.departure.findUnique({
      where: { id: departureId },
      select: tripSelect,
    });
    return row ? toTripDeparture(row) : null;
  }

  async isDriverAssignedToVessel(driverId: string, vesselId: string): Promise<boolean> {
    const row = await this.prisma.vesselDriver.findFirst({
      where: { driverId, vesselId, unassignedAt: null },
      select: { id: true },
    });
    return row !== null;
  }

  async isDriverUsingVessel(driverId: string, vesselId: string): Promise<boolean> {
    const row = await this.prisma.vesselDriver.findFirst({
      where: { driverId, vesselId, unassignedAt: null, activeSince: { not: null } },
      select: { id: true },
    });
    return row !== null;
  }

  async requestTripStartInTx(params: {
    departureId: string;
    requestedAt: Date;
    requestedById: string;
    audit: { userId: string | null; action: string; details?: Record<string, unknown> };
  }): Promise<TripDeparture> {
    return this.prisma.$transaction(async (tx) => {
      const first = await tx.departure.findUnique({
        where: { id: params.departureId },
        select: { originDockId: true },
      });
      if (!first) {
        throw new DomainError("DEPARTURE_NOT_FOUND", "No se encontró la salida indicada.");
      }
      await lockDock(tx, first.originDockId);

      const current = await tx.departure.findUnique({ where: { id: params.departureId } });
      if (!current) {
        throw new DomainError("DEPARTURE_NOT_FOUND", "No se encontró la salida indicada.");
      }
      if (current.status !== "BOARDING" && current.status !== "BOARDING_CLOSED") {
        throw new DomainError(
          "INVALID_DEPARTURE_STATE",
          "Solo puedes solicitar salida cuando tu embarcación está abordando o con abordaje cerrado.",
        );
      }
      if (current.startRequestedAt !== null) {
        throw new DomainError(
          "START_ALREADY_REQUESTED",
          "Ya enviaste una solicitud de salida para este viaje.",
        );
      }

      const updatedCount = await tx.departure.updateMany({
        where: {
          id: current.id,
          status: current.status,
          startRequestedAt: null,
          version: current.version,
        },
        data: {
          startRequestedAt: params.requestedAt,
          startRequestedById: params.requestedById,
          version: { increment: 1 },
        },
      });
      if (updatedCount.count === 0) {
        throw new DomainError(
          "CONCURRENT_DEPARTURE_UPDATE",
          "El estado de la salida cambió de forma concurrente.",
        );
      }

      const updated = await tx.departure.findUniqueOrThrow({
        where: { id: current.id },
        select: tripSelect,
      });

      await tx.auditLog.create({
        data: {
          userId: params.audit.userId,
          action: params.audit.action,
          entity: "departures",
          entityId: updated.id,
          details: (params.audit.details ?? {}) as Prisma.InputJsonValue,
        },
      });

      return toTripDeparture(updated);
    });
  }

  async clearTripStartRequestInTx(params: {
    departureId: string;
    audit: { userId: string | null; action: string; details?: Record<string, unknown> };
  }): Promise<TripDeparture> {
    return this.prisma.$transaction(async (tx) => {
      const first = await tx.departure.findUnique({
        where: { id: params.departureId },
        select: { originDockId: true },
      });
      if (!first) {
        throw new DomainError("DEPARTURE_NOT_FOUND", "No se encontró la salida indicada.");
      }
      await lockDock(tx, first.originDockId);

      const current = await tx.departure.findUnique({ where: { id: params.departureId } });
      if (!current) {
        throw new DomainError("DEPARTURE_NOT_FOUND", "No se encontró la salida indicada.");
      }
      if (current.status !== "BOARDING" && current.status !== "BOARDING_CLOSED") {
        throw new DomainError(
          "INVALID_DEPARTURE_STATE",
          "La salida ya no está esperando confirmación.",
        );
      }
      if (current.startRequestedAt === null) {
        throw new DomainError(
          "START_NOT_REQUESTED",
          "Esta salida no tiene una solicitud de salida pendiente.",
        );
      }

      const updatedCount = await tx.departure.updateMany({
        where: {
          id: current.id,
          status: current.status,
          startRequestedAt: { not: null },
          version: current.version,
        },
        data: {
          startRequestedAt: null,
          startRequestedById: null,
          version: { increment: 1 },
        },
      });
      if (updatedCount.count === 0) {
        throw new DomainError(
          "CONCURRENT_DEPARTURE_UPDATE",
          "Otro usuario ya atendió esta solicitud de salida.",
        );
      }

      const updated = await tx.departure.findUniqueOrThrow({
        where: { id: current.id },
        select: tripSelect,
      });

      await tx.auditLog.create({
        data: {
          userId: params.audit.userId,
          action: params.audit.action,
          entity: "departures",
          entityId: updated.id,
          details: (params.audit.details ?? {}) as Prisma.InputJsonValue,
        },
      });

      return toTripDeparture(updated);
    });
  }

  async requestSeatReleaseInTx(params: {
    departureId: string;
    requestedAt: Date;
    requestedById: string;
    audit: { userId: string | null; action: string; details?: Record<string, unknown> };
  }): Promise<TripDeparture> {
    return this.prisma.$transaction(async (tx) => {
      const first = await tx.departure.findUnique({
        where: { id: params.departureId },
        select: { originDockId: true },
      });
      if (!first) {
        throw new DomainError("DEPARTURE_NOT_FOUND", "No se encontró la salida indicada.");
      }
      await lockDock(tx, first.originDockId);

      const current = await tx.departure.findUnique({ where: { id: params.departureId } });
      if (!current) {
        throw new DomainError("DEPARTURE_NOT_FOUND", "No se encontró la salida indicada.");
      }
      if (current.vesselKind !== "BOAT") {
        throw new DomainError(
          "FERRY_NOT_ALLOWED",
          "El aviso de asiento libre solo aplica a lanchas.",
        );
      }
      if (current.status !== "BOARDING_CLOSED") {
        throw new DomainError(
          "INVALID_DEPARTURE_STATE",
          "Solo puedes avisar asiento libre cuando el abordaje está cerrado.",
        );
      }
      if (current.occupiedSeats >= current.passengerCapacity) {
        throw new DomainError("DEPARTURE_FULL", "No hay lugares libres en esta salida.");
      }
      if (current.seatReleaseRequestedAt !== null) {
        throw new DomainError(
          "SEAT_RELEASE_ALREADY_REQUESTED",
          "Ya enviaste un aviso de asiento libre para esta salida.",
        );
      }

      const updatedCount = await tx.departure.updateMany({
        where: {
          id: current.id,
          status: "BOARDING_CLOSED",
          seatReleaseRequestedAt: null,
          version: current.version,
        },
        data: {
          seatReleaseRequestedAt: params.requestedAt,
          seatReleaseRequestedById: params.requestedById,
          version: { increment: 1 },
        },
      });
      if (updatedCount.count === 0) {
        throw new DomainError(
          "CONCURRENT_DEPARTURE_UPDATE",
          "El estado de la salida cambió de forma concurrente.",
        );
      }

      const updated = await tx.departure.findUniqueOrThrow({
        where: { id: current.id },
        select: tripSelect,
      });

      await tx.auditLog.create({
        data: {
          userId: params.audit.userId,
          action: params.audit.action,
          entity: "departures",
          entityId: updated.id,
          details: (params.audit.details ?? {}) as Prisma.InputJsonValue,
        },
      });

      return toTripDeparture(updated);
    });
  }

  async clearSeatReleaseRequestInTx(params: {
    departureId: string;
    audit: { userId: string | null; action: string; details?: Record<string, unknown> };
  }): Promise<TripDeparture> {
    return this.prisma.$transaction(async (tx) => {
      const first = await tx.departure.findUnique({
        where: { id: params.departureId },
        select: { originDockId: true },
      });
      if (!first) {
        throw new DomainError("DEPARTURE_NOT_FOUND", "No se encontró la salida indicada.");
      }
      await lockDock(tx, first.originDockId);

      const current = await tx.departure.findUnique({ where: { id: params.departureId } });
      if (!current) {
        throw new DomainError("DEPARTURE_NOT_FOUND", "No se encontró la salida indicada.");
      }
      if (current.status !== "BOARDING_CLOSED") {
        throw new DomainError(
          "INVALID_DEPARTURE_STATE",
          "La salida ya no está con abordaje cerrado.",
        );
      }
      if (current.seatReleaseRequestedAt === null) {
        throw new DomainError(
          "SEAT_RELEASE_NOT_REQUESTED",
          "Esta salida no tiene un aviso de asiento libre pendiente.",
        );
      }

      const updatedCount = await tx.departure.updateMany({
        where: {
          id: current.id,
          status: "BOARDING_CLOSED",
          seatReleaseRequestedAt: { not: null },
          version: current.version,
        },
        data: {
          seatReleaseRequestedAt: null,
          seatReleaseRequestedById: null,
          version: { increment: 1 },
        },
      });
      if (updatedCount.count === 0) {
        throw new DomainError(
          "CONCURRENT_DEPARTURE_UPDATE",
          "Otro usuario ya atendió este aviso de asiento libre.",
        );
      }

      const updated = await tx.departure.findUniqueOrThrow({
        where: { id: current.id },
        select: tripSelect,
      });

      await tx.auditLog.create({
        data: {
          userId: params.audit.userId,
          action: params.audit.action,
          entity: "departures",
          entityId: updated.id,
          details: (params.audit.details ?? {}) as Prisma.InputJsonValue,
        },
      });

      return toTripDeparture(updated);
    });
  }

  async requestQueueExitInTx(params: {
    departureId: string;
    requestedAt: Date;
    requestedById: string;
    audit: { userId: string | null; action: string; details?: Record<string, unknown> };
  }): Promise<TripDeparture> {
    return this.prisma.$transaction(async (tx) => {
      const first = await tx.departure.findUnique({
        where: { id: params.departureId },
        select: { originDockId: true },
      });
      if (!first) {
        throw new DomainError("DEPARTURE_NOT_FOUND", "No se encontró la salida indicada.");
      }
      await lockDock(tx, first.originDockId);
      await tx.$executeRaw`SELECT id FROM departures WHERE id = ${params.departureId}::uuid FOR UPDATE`;

      const current = await tx.departure.findUnique({ where: { id: params.departureId } });
      if (!current) {
        throw new DomainError("DEPARTURE_NOT_FOUND", "No se encontró la salida indicada.");
      }
      if (current.status !== "QUEUED") {
        throw new DomainError(
          "INVALID_DEPARTURE_STATE",
          "Solo puedes solicitar salir de la fila cuando estás formado en fila.",
        );
      }
      if (current.arrivalConfirmedAt === null) {
        throw new DomainError(
          "ARRIVAL_NOT_CONFIRMED",
          "Tu llegada aún no está confirmada; puedes cambiar de muelle o dejar de usar directamente.",
        );
      }
      if (current.queueExitRequestedAt !== null) {
        throw new DomainError(
          "QUEUE_EXIT_ALREADY_REQUESTED",
          "Ya enviaste una solicitud para salir de la fila.",
        );
      }

      const updatedCount = await tx.departure.updateMany({
        where: {
          id: current.id,
          status: "QUEUED",
          arrivalConfirmedAt: { not: null },
          queueExitRequestedAt: null,
          version: current.version,
        },
        data: {
          queueExitRequestedAt: params.requestedAt,
          queueExitRequestedById: params.requestedById,
          version: { increment: 1 },
        },
      });
      if (updatedCount.count === 0) {
        throw new DomainError(
          "CONCURRENT_DEPARTURE_UPDATE",
          "El estado de la salida cambió de forma concurrente.",
        );
      }

      const updated = await tx.departure.findUniqueOrThrow({
        where: { id: current.id },
        select: tripSelect,
      });

      await tx.auditLog.create({
        data: {
          userId: params.audit.userId,
          action: params.audit.action,
          entity: "departures",
          entityId: updated.id,
          details: (params.audit.details ?? {}) as Prisma.InputJsonValue,
        },
      });

      return toTripDeparture(updated);
    });
  }

  async clearQueueExitRequestInTx(params: {
    departureId: string;
    audit: { userId: string | null; action: string; details?: Record<string, unknown> };
  }): Promise<TripDeparture> {
    return this.prisma.$transaction(async (tx) => {
      const first = await tx.departure.findUnique({
        where: { id: params.departureId },
        select: { originDockId: true },
      });
      if (!first) {
        throw new DomainError("DEPARTURE_NOT_FOUND", "No se encontró la salida indicada.");
      }
      await lockDock(tx, first.originDockId);
      await tx.$executeRaw`SELECT id FROM departures WHERE id = ${params.departureId}::uuid FOR UPDATE`;

      const current = await tx.departure.findUnique({ where: { id: params.departureId } });
      if (!current) {
        throw new DomainError("DEPARTURE_NOT_FOUND", "No se encontró la salida indicada.");
      }
      if (current.status !== "QUEUED") {
        throw new DomainError(
          "INVALID_DEPARTURE_STATE",
          "La salida ya no está formada en la fila.",
        );
      }
      if (current.queueExitRequestedAt === null) {
        throw new DomainError(
          "QUEUE_EXIT_NOT_REQUESTED",
          "Esta salida no tiene una solicitud pendiente para salir de la fila.",
        );
      }

      const updatedCount = await tx.departure.updateMany({
        where: {
          id: current.id,
          status: "QUEUED",
          queueExitRequestedAt: { not: null },
          version: current.version,
        },
        data: {
          queueExitRequestedAt: null,
          queueExitRequestedById: null,
          version: { increment: 1 },
        },
      });
      if (updatedCount.count === 0) {
        throw new DomainError(
          "CONCURRENT_DEPARTURE_UPDATE",
          "Otro usuario ya atendió esta solicitud para salir de la fila.",
        );
      }

      const updated = await tx.departure.findUniqueOrThrow({
        where: { id: current.id },
        select: tripSelect,
      });

      await tx.auditLog.create({
        data: {
          userId: params.audit.userId,
          action: params.audit.action,
          entity: "departures",
          entityId: updated.id,
          details: (params.audit.details ?? {}) as Prisma.InputJsonValue,
        },
      });

      return toTripDeparture(updated);
    });
  }

  async startTripInTx(params: {
    departureId: string;
    fromStatus: DepartureStatus;
    closedBoardingAt: Date | null;
    departedAt: Date;
    startedById: string;
    audit: { userId: string | null; action: string; details?: Record<string, unknown> };
  }): Promise<TripDeparture> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const first = await tx.departure.findUnique({
          where: { id: params.departureId },
          select: { originDockId: true },
        });
        if (!first) {
          throw new DomainError("DEPARTURE_NOT_FOUND", "No se encontró la salida indicada.");
        }
        await lockDock(tx, first.originDockId);

        // Se vuelve a leer ya con el candado: otro cambio pudo adelantarse.
        const current = await tx.departure.findUnique({ where: { id: params.departureId } });
        if (!current || current.status !== params.fromStatus) {
          throw new DomainError(
            "CONCURRENT_DEPARTURE_UPDATE",
            "El estado de la salida cambió de forma concurrente.",
          );
        }
        if (current.startRequestedAt === null) {
          throw new DomainError(
            "START_NOT_REQUESTED",
            "El chofer debe solicitar la salida antes de poder confirmarla.",
          );
        }

        const updated = await tx.departure.update({
          where: { id: current.id, version: current.version },
          data: {
            status: "IN_TRANSIT",
            queuePosition: null,
            departedAt: params.departedAt,
            startedById: params.startedById,
            seatReleaseRequestedAt: null,
            seatReleaseRequestedById: null,
            version: { increment: 1 },
            ...(params.closedBoardingAt ? { boardingClosedAt: params.closedBoardingAt } : {}),
          },
          select: tripSelect,
        });

        await tx.auditLog.create({
          data: {
            userId: params.audit.userId,
            action: params.audit.action,
            entity: "departures",
            entityId: updated.id,
            details: (params.audit.details ?? {}) as Prisma.InputJsonValue,
          },
        });

        return toTripDeparture(updated);
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new DomainError(
          "DRIVER_ALREADY_IN_TRANSIT",
          "El chofer ya tiene un viaje en curso. Debe terminarlo antes de iniciar otro.",
        );
      }
      throw error;
    }
  }
}
