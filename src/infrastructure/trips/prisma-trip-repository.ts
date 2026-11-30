import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import type { DepartureStatus } from "@/domain/departures/departure-state";
import { DomainError } from "@/domain/shared/domain-error";
import type { TripDeparture, TripRepository } from "@/application/trips/ports";

const tripSelect = {
  id: true,
  vesselId: true,
  driverId: true,
  originDockId: true,
  destinationDockId: true,
  status: true,
  occupiedSeats: true,
  passengerCapacity: true,
  departedAt: true,
  arrivedAt: true,
} as const;

function toTripDeparture(row: {
  id: string;
  vesselId: string;
  driverId: string | null;
  originDockId: string;
  destinationDockId: string;
  status: string;
  occupiedSeats: number;
  passengerCapacity: number;
  departedAt: Date | null;
  arrivedAt: Date | null;
}): TripDeparture {
  return { ...row, status: row.status as DepartureStatus };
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

        const updated = await tx.departure.update({
          where: { id: current.id, version: current.version },
          data: {
            status: "IN_TRANSIT",
            queuePosition: null,
            departedAt: params.departedAt,
            startedById: params.startedById,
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
          "Ya tienes un viaje en curso. Termínalo antes de iniciar otro.",
        );
      }
      throw error;
    }
  }
}
