import type {
  DriverCurrentActiveDeparture,
  DriverVesselUsageRepository,
  DriverVesselUsageResult,
} from "@/application/trips/ports";
import type { DepartureStatus } from "@/domain/departures/departure-state";
import { DomainError } from "@/domain/shared/domain-error";
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { auditLogData } from "@/infrastructure/audit/prisma-audit-logger";

const ACTIVE_DEPARTURE_STATUSES = ["QUEUED", "BOARDING", "BOARDING_CLOSED", "IN_TRANSIT"] as const;
const BUSY_DEPARTURE_STATUSES = new Set(["BOARDING", "BOARDING_CLOSED", "IN_TRANSIT"]);

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

/**
 * Cancela la salida `QUEUED` de una embarcación y renumera la fila de su muelle y tipo
 * en la misma transacción (misma lógica de "vuelta vacía" que `declareDriverDockInTx`).
 */
async function cancelQueuedDepartureAndRenumber(
  tx: Prisma.TransactionClient,
  params: {
    departureId: string;
    originDockId: string;
    vesselKind: "BOAT" | "FERRY";
    driverId: string;
    reason: string;
    at: Date;
  },
): Promise<void> {
  await tx.$executeRaw`SELECT id FROM docks WHERE id = ${params.originDockId}::uuid FOR UPDATE`;
  await tx.$executeRaw`SELECT id FROM departures WHERE id = ${params.departureId}::uuid FOR UPDATE`;

  const reservedCount = await tx.boarding.count({
    where: { departureId: params.departureId, status: "BOARDED" },
  });
  if (reservedCount > 0) {
    throw new DomainError(
      "DEPARTURE_HAS_RESERVATIONS",
      `Tu lancha tiene ${reservedCount} ${reservedCount === 1 ? "pasajero" : "pasajeros"} con lugar apartado. Pide al administrador que cancele la salida para reembolsarles.`,
    );
  }

  await tx.departure.update({
    where: { id: params.departureId },
    data: {
      status: "CANCELLED",
      queuePosition: null,
      cancelReason: params.reason,
      version: { increment: 1 },
    },
  });

  const remaining = await tx.departure.findMany({
    where: {
      originDockId: params.originDockId,
      vesselKind: params.vesselKind,
      status: "QUEUED",
    },
    orderBy: [{ queuePosition: "asc" }, { createdAt: "asc" }],
    select: { id: true },
  });

  for (let i = 0; i < remaining.length; i += 1) {
    await tx.departure.update({
      where: { id: remaining[i].id },
      data: { queuePosition: i + 1, version: { increment: 1 } },
    });
  }

  await tx.auditLog.create({
    data: auditLogData({
      userId: params.driverId,
      action: "DEPARTURE_CANCELLED",
      entity: "departures",
      entityId: params.departureId,
      details: {
        reason: params.reason,
        originDockId: params.originDockId,
        vesselKind: params.vesselKind,
        cancelledAt: params.at.toISOString(),
      },
    }),
  });
}

export class PrismaDriverVesselUsageRepository implements DriverVesselUsageRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async findCurrentActiveDeparture(driverId: string): Promise<DriverCurrentActiveDeparture | null> {
    const currentActive = await this.prisma.vesselDriver.findFirst({
      where: {
        driverId,
        unassignedAt: null,
        activeSince: { not: null },
      },
      select: { vesselId: true },
    });
    if (!currentActive) return null;

    const dep = await this.prisma.departure.findFirst({
      where: {
        vesselId: currentActive.vesselId,
        status: { in: [...ACTIVE_DEPARTURE_STATUSES] },
      },
      select: {
        id: true,
        vesselId: true,
        status: true,
        arrivalConfirmedAt: true,
        originDock: { select: { name: true } },
      },
    });
    if (!dep) return null;

    return {
      id: dep.id,
      vesselId: dep.vesselId,
      status: dep.status as DepartureStatus,
      arrivalConfirmedAt: dep.arrivalConfirmedAt,
      originDockName: dep.originDock.name,
    };
  }

  async useVesselInTx(params: {
    driverId: string;
    vesselId: string;
    at: Date;
  }): Promise<DriverVesselUsageResult> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        // Bloqueo determinista de las asignaciones vigentes del chofer y de la embarcación.
        await tx.$executeRaw`
          SELECT id FROM vessel_drivers
          WHERE unassigned_at IS NULL
            AND (driver_id = ${params.driverId}::uuid OR vessel_id = ${params.vesselId}::uuid)
          ORDER BY id ASC
          FOR UPDATE`;

        const assignments = await tx.vesselDriver.findMany({
          where: {
            unassignedAt: null,
            OR: [{ driverId: params.driverId }, { vesselId: params.vesselId }],
          },
          include: {
            vessel: { select: { id: true, code: true, name: true, status: true } },
            driver: { select: { id: true, fullName: true } },
          },
        });

        const myAssignment = assignments.find(
          (a) => a.driverId === params.driverId && a.vesselId === params.vesselId,
        );
        if (!myAssignment) {
          throw new DomainError("VESSEL_ACCESS_DENIED", "Esta embarcación no está asignada a ti.");
        }

        if (myAssignment.vessel.status !== "ACTIVE") {
          throw new DomainError("VESSEL_NOT_ACTIVE", "Solo puedes usar una embarcación activa.");
        }

        const otherInUse = assignments.find(
          (a) =>
            a.vesselId === params.vesselId &&
            a.driverId !== params.driverId &&
            a.activeSince !== null,
        );
        if (otherInUse) {
          throw new DomainError(
            "VESSEL_IN_USE",
            `${otherInUse.driver.fullName} ya está usando esta embarcación.`,
          );
        }

        // Ya la tiene en uso: operación idempotente.
        if (myAssignment.activeSince !== null) {
          return {
            vesselId: params.vesselId,
            previousVesselId: null,
            cancelledDepartureId: null,
          };
        }

        const currentActive = assignments.find(
          (a) =>
            a.driverId === params.driverId &&
            a.vesselId !== params.vesselId &&
            a.activeSince !== null,
        );

        let previousVesselId: string | null = null;
        let cancelledDepartureId: string | null = null;

        if (currentActive) {
          previousVesselId = currentActive.vesselId;
          const activeDep = await tx.departure.findFirst({
            where: {
              vesselId: currentActive.vesselId,
              status: { in: [...ACTIVE_DEPARTURE_STATUSES] },
            },
            select: {
              id: true,
              status: true,
              originDockId: true,
              vesselKind: true,
              driverId: true,
              arrivalConfirmedAt: true,
              originDock: { select: { name: true } },
            },
          });

          if (activeDep) {
            if (BUSY_DEPARTURE_STATUSES.has(activeDep.status)) {
              throw new DomainError(
                "CURRENT_VESSEL_BUSY",
                "Termina el viaje o el abordaje antes de cambiar de embarcación.",
              );
            }
            if (activeDep.status === "QUEUED") {
              if (activeDep.arrivalConfirmedAt !== null) {
                throw new DomainError(
                  "QUEUE_EXIT_REQUIRED",
                  `Ya estás en la fila de ${activeDep.originDock.name}. Solicita al administrador salir de la fila.`,
                );
              }
              await cancelQueuedDepartureAndRenumber(tx, {
                departureId: activeDep.id,
                originDockId: activeDep.originDockId,
                vesselKind: activeDep.vesselKind,
                driverId: params.driverId,
                reason: "El chofer cambió de embarcación",
                at: params.at,
              });
              cancelledDepartureId = activeDep.id;
            }
          }

          await tx.vesselDriver.update({
            where: { id: currentActive.id },
            data: { activeSince: null },
          });
        }

        await tx.vesselDriver.update({
          where: { id: myAssignment.id },
          data: { activeSince: params.at },
        });

        await tx.auditLog.create({
          data: auditLogData({
            userId: params.driverId,
            action: "DRIVER_VESSEL_IN_USE",
            entity: "vessels",
            entityId: params.vesselId,
            details: {
              vesselId: params.vesselId,
              vesselCode: myAssignment.vessel.code,
              previousVesselId,
              cancelledDepartureId,
              activeSince: params.at.toISOString(),
            },
          }),
        });

        return {
          vesselId: params.vesselId,
          previousVesselId,
          cancelledDepartureId,
        };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new DomainError("VESSEL_IN_USE", "Otro chofer ya está usando esta embarcación.");
      }
      throw error;
    }
  }

  async releaseVesselInTx(params: {
    driverId: string;
    at: Date;
  }): Promise<DriverVesselUsageResult> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        SELECT id FROM vessel_drivers
        WHERE unassigned_at IS NULL AND driver_id = ${params.driverId}::uuid
        ORDER BY id ASC
        FOR UPDATE`;

      const currentActive = await tx.vesselDriver.findFirst({
        where: {
          driverId: params.driverId,
          unassignedAt: null,
          activeSince: { not: null },
        },
        include: {
          vessel: { select: { id: true, code: true } },
        },
      });

      if (!currentActive) {
        return {
          vesselId: null,
          previousVesselId: null,
          cancelledDepartureId: null,
        };
      }

      let cancelledDepartureId: string | null = null;
      const activeDep = await tx.departure.findFirst({
        where: {
          vesselId: currentActive.vesselId,
          status: { in: [...ACTIVE_DEPARTURE_STATUSES] },
        },
        select: {
          id: true,
          status: true,
          originDockId: true,
          vesselKind: true,
          arrivalConfirmedAt: true,
          originDock: { select: { name: true } },
        },
      });

      if (activeDep) {
        if (BUSY_DEPARTURE_STATUSES.has(activeDep.status)) {
          throw new DomainError(
            "CURRENT_VESSEL_BUSY",
            "Termina el viaje o el abordaje antes de dejar de usar esta embarcación.",
          );
        }
        if (activeDep.status === "QUEUED") {
          if (activeDep.arrivalConfirmedAt !== null) {
            throw new DomainError(
              "QUEUE_EXIT_REQUIRED",
              `Ya estás en la fila de ${activeDep.originDock.name}. Solicita al administrador salir de la fila.`,
            );
          }
          await cancelQueuedDepartureAndRenumber(tx, {
            departureId: activeDep.id,
            originDockId: activeDep.originDockId,
            vesselKind: activeDep.vesselKind,
            driverId: params.driverId,
            reason: "El chofer dejó de usar la embarcación",
            at: params.at,
          });
          cancelledDepartureId = activeDep.id;
        }
      }

      await tx.vesselDriver.update({
        where: { id: currentActive.id },
        data: { activeSince: null },
      });

      await tx.auditLog.create({
        data: auditLogData({
          userId: params.driverId,
          action: "DRIVER_VESSEL_RELEASED",
          entity: "vessels",
          entityId: currentActive.vesselId,
          details: {
            vesselId: currentActive.vesselId,
            vesselCode: currentActive.vessel.code,
            cancelledDepartureId,
            releasedAt: params.at.toISOString(),
          },
        }),
      });

      return {
        vesselId: null,
        previousVesselId: currentActive.vesselId,
        cancelledDepartureId,
      };
    });
  }
}
