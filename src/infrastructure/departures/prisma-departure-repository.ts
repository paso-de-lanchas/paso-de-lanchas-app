import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import type { AuditEntry } from "@/application/shared/ports";
import { auditLogData } from "@/infrastructure/audit/prisma-audit-logger";
import {
  recordBoardingCancellation,
  resolveRefundCashShiftInTx,
} from "@/infrastructure/boarding/record-boarding-cancellation";
import { createNotificationIfEnabledInTx } from "@/infrastructure/notifications/prisma-notification-repository";
import { DomainError } from "@/domain/shared/domain-error";
import { maskPhone } from "@/domain/shared/mask-contact";
import { Money } from "@/domain/shared/money";
import type { DepartureStatus } from "@/domain/departures/departure-state";
import { reorderQueue } from "@/domain/departures/queue";
import {
  requeueAtFront,
  type AssessReopenBoardingInput,
  type ReopenBoardingDecision,
} from "@/domain/departures/reopen-boarding";
import type { VehicleSpace } from "@/domain/fleet/vehicle-space";
import type { VesselKind } from "@/domain/fleet/vessel";
import type { MarkBoardingCancelledParams } from "@/application/departures/refund-boarding";
import {
  processBoardingRefunds,
  type RefundBoardingsSummary,
} from "@/application/departures/refund-boardings";
import type {
  CashRefundRecordInput,
  ConfirmQueueExitResult,
  CreateDepartureData,
  CreateNotificationInput,
  CreateWaitlistEntryData,
  DepartureBoardingForCancel,
  DepartureBoardingItem,
  DepartureRecord,
  DepartureRepository,
  DepartureUnitOfWork,
  DockSummary,
  EligibleVessel,
  RefundPassengerInput,
  ReopenBoardingResult,
  WaitlistEntryRecord,
} from "@/application/departures/ports";

type TxClient = Prisma.TransactionClient | PrismaClient;

function asTx(tx: unknown, fallback: PrismaClient): TxClient {
  return (tx as TxClient | undefined) ?? fallback;
}

const ACTIVE_DEPARTURE_STATUSES: DepartureStatus[] = [
  "QUEUED",
  "BOARDING",
  "BOARDING_CLOSED",
  "IN_TRANSIT",
];

const departureInclude = {
  vehicleCapacity: {
    orderBy: { space: "asc" as const },
    select: {
      space: true,
      capacity: true,
      occupied: true,
    },
  },
};

function toDepartureRecord(row: {
  id: string;
  vesselId: string;
  vesselKind: string;
  driverId: string | null;
  originDockId: string;
  destinationDockId: string;
  status: string;
  queuePosition: number | null;
  passengerCapacity: number;
  occupiedSeats: number;
  returnOfId?: string | null;
  cancelReason?: string | null;
  arrivalConfirmedAt?: Date | null;
  arrivalConfirmedById?: string | null;
  startRequestedAt?: Date | null;
  startRequestedById?: string | null;
  seatReleaseRequestedAt?: Date | null;
  seatReleaseRequestedById?: string | null;
  queueExitRequestedAt?: Date | null;
  queueExitRequestedById?: string | null;
  boardingStartedAt: Date | null;
  boardingClosedAt: Date | null;
  createdAt: Date;
  vehicleCapacity?: Array<{
    space: VehicleSpace;
    capacity: number;
    occupied: number;
  }>;
}): DepartureRecord {
  return {
    id: row.id,
    vesselId: row.vesselId,
    vesselKind: row.vesselKind as VesselKind,
    driverId: row.driverId,
    originDockId: row.originDockId,
    destinationDockId: row.destinationDockId,
    status: row.status as DepartureStatus,
    queuePosition: row.queuePosition,
    passengerCapacity: row.passengerCapacity,
    occupiedSeats: row.occupiedSeats,
    returnOfId: row.returnOfId ?? null,
    cancelReason: row.cancelReason ?? null,
    arrivalConfirmedAt: row.arrivalConfirmedAt ?? null,
    arrivalConfirmedById: row.arrivalConfirmedById ?? null,
    startRequestedAt: row.startRequestedAt ?? null,
    startRequestedById: row.startRequestedById ?? null,
    seatReleaseRequestedAt: row.seatReleaseRequestedAt ?? null,
    seatReleaseRequestedById: row.seatReleaseRequestedById ?? null,
    queueExitRequestedAt: row.queueExitRequestedAt ?? null,
    queueExitRequestedById: row.queueExitRequestedById ?? null,
    boardingStartedAt: row.boardingStartedAt,
    boardingClosedAt: row.boardingClosedAt,
    createdAt: row.createdAt,
    vehicleCapacities: (row.vehicleCapacity ?? []).map((vc) => ({
      space: vc.space,
      capacity: vc.capacity,
      occupied: vc.occupied,
    })),
  };
}

function toWaitlistRecord(row: {
  id: string;
  dockId: string;
  passengerId: string | null;
  label: string | null;
  status: string;
  priority: number;
  originBoardingId: string | null;
  boardingId: string | null;
  createdById: string;
  createdAt: Date;
}): WaitlistEntryRecord {
  return {
    id: row.id,
    dockId: row.dockId,
    passengerId: row.passengerId,
    label: row.label,
    status: row.status as WaitlistEntryRecord["status"],
    priority: row.priority,
    originBoardingId: row.originBoardingId,
    boardingId: row.boardingId,
    createdById: row.createdById,
    createdAt: row.createdAt,
  };
}

async function lockDock(tx: Prisma.TransactionClient, dockId: string): Promise<void> {
  await tx.$executeRaw`SELECT id FROM docks WHERE id = ${dockId}::uuid FOR UPDATE`;
}

export class PrismaDepartureRepository implements DepartureRepository {
  readonly unitOfWork: DepartureUnitOfWork;

  constructor(private readonly prisma: PrismaClient) {
    this.unitOfWork = {
      run: async <T>(work: (tx: unknown) => Promise<T>): Promise<T> => {
        return this.prisma.$transaction(async (tx) => work(tx));
      },

      lockDepartureForUpdate: async (
        tx: unknown,
        departureId: string,
      ): Promise<DepartureRecord | null> => {
        const client = asTx(tx, this.prisma);
        const rows = await client.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM departures WHERE id = ${departureId}::uuid FOR UPDATE
        `;
        if (rows.length === 0) return null;
        return this.findDepartureByIdWithClient(client, departureId);
      },

      markDepartureCancelled: async (
        tx: unknown,
        params: {
          departureId: string;
          fromStatus: DepartureStatus;
          cancelReason: string;
        },
      ): Promise<DepartureRecord> => {
        const client = asTx(tx, this.prisma);
        const updated = await client.departure.updateMany({
          where: {
            id: params.departureId,
            status: params.fromStatus,
          },
          data: {
            status: "CANCELLED",
            queuePosition: null,
            cancelReason: params.cancelReason,
            seatReleaseRequestedAt: null,
            seatReleaseRequestedById: null,
            queueExitRequestedAt: null,
            queueExitRequestedById: null,
            version: { increment: 1 },
          },
        });
        if (updated.count === 0) {
          throw new DomainError(
            "DEPARTURE_CONFLICT",
            "El estado de la salida cambió de forma concurrente al intentar cancelarla.",
          );
        }
        const record = await this.findDepartureByIdWithClient(client, params.departureId);
        if (!record) {
          throw new DomainError("DEPARTURE_NOT_FOUND", "No se encontró la salida tras cancelarla.");
        }
        if (params.fromStatus === "QUEUED") {
          const remaining = await client.departure.findMany({
            where: {
              originDockId: record.originDockId,
              vesselKind: record.vesselKind,
              status: "QUEUED",
            },
            orderBy: [{ queuePosition: "asc" }, { createdAt: "asc" }],
            select: { id: true, queuePosition: true },
          });
          const reordered = reorderQueue(remaining);
          for (const item of reordered) {
            await client.departure.update({
              where: { id: item.id },
              data: { queuePosition: item.queuePosition },
            });
          }
        }
        return record;
      },

      cancelOtherActiveDeparturesForVessel: async (
        tx: unknown,
        params: {
          vesselId: string;
          excludeDepartureId: string;
          cancelReason: string;
          actorUserId?: string;
          actorDeviceId?: string | null;
          cancelledAt?: Date;
          onRefundSummary?: (summary: RefundBoardingsSummary) => void;
        },
      ): Promise<number> => {
        const client = asTx(tx, this.prisma);
        const others = await client.departure.findMany({
          where: {
            vesselId: params.vesselId,
            id: { not: params.excludeDepartureId },
            status: { in: ["QUEUED", "BOARDING", "BOARDING_CLOSED"] },
          },
          select: {
            id: true,
            originDockId: true,
            vesselKind: true,
          },
        });
        if (others.length === 0) return 0;

        for (const other of others) {
          await client.$executeRaw`SELECT id FROM departures WHERE id = ${other.id}::uuid FOR UPDATE`;
        }

        await client.departure.updateMany({
          where: {
            id: { in: others.map((d) => d.id) },
            status: { in: ["QUEUED", "BOARDING", "BOARDING_CLOSED"] },
          },
          data: {
            status: "CANCELLED",
            queuePosition: null,
            cancelReason: params.cancelReason,
            seatReleaseRequestedAt: null,
            seatReleaseRequestedById: null,
            queueExitRequestedAt: null,
            queueExitRequestedById: null,
            version: { increment: 1 },
          },
        });

        for (const other of others) {
          const otherBoardings = await this.unitOfWork.listBoardingsForDeparture(tx, other.id);
          if (otherBoardings.some((b) => b.status === "BOARDED")) {
            const summary = await processBoardingRefunds(
              tx,
              {
                markBoardingCancelled: this.unitOfWork.markBoardingCancelled.bind(this.unitOfWork),
                creditWalletRefund: this.unitOfWork.creditWalletRefund.bind(this.unitOfWork),
                recordCashRefund: this.unitOfWork.recordCashRefund.bind(this.unitOfWork),
                createNotification: this.unitOfWork.createNotification.bind(this.unitOfWork),
              },
              {
                boardings: otherBoardings,
                departureId: other.id,
                reason: params.cancelReason,
                reasonPrefix: "Reembolso por cancelación de salida",
                notificationType: "DEPARTURE_CANCELLED",
                notificationTitle: "Salida cancelada",
                actorUserId: params.actorUserId ?? "",
                actorDeviceId: params.actorDeviceId ?? null,
                cancelledAt: params.cancelledAt ?? new Date(),
              },
            );
            params.onRefundSummary?.(summary);
          }
        }

        const affectedPairs = new Map<string, { dockId: string; vesselKind: VesselKind }>();
        for (const other of others) {
          const key = `${other.originDockId}:${other.vesselKind}`;
          if (!affectedPairs.has(key)) {
            affectedPairs.set(key, {
              dockId: other.originDockId,
              vesselKind: other.vesselKind as VesselKind,
            });
          }
        }

        for (const { dockId, vesselKind } of affectedPairs.values()) {
          const remaining = await client.departure.findMany({
            where: {
              originDockId: dockId,
              vesselKind,
              status: "QUEUED",
            },
            orderBy: [{ queuePosition: "asc" }, { createdAt: "asc" }],
            select: { id: true, queuePosition: true },
          });
          const reordered = reorderQueue(remaining);
          for (const item of reordered) {
            await client.departure.update({
              where: { id: item.id },
              data: { queuePosition: item.queuePosition },
            });
          }
        }

        return others.length;
      },

      listBoardingsForDeparture: async (
        tx: unknown,
        departureId: string,
      ): Promise<DepartureBoardingForCancel[]> => {
        const client = asTx(tx, this.prisma);
        const rows = await client.boarding.findMany({
          where: { departureId },
          orderBy: { seatNumber: "asc" },
        });
        const saleIds = Array.from(new Set(rows.map((b) => b.saleId)));
        const sales =
          saleIds.length > 0
            ? await client.sale.findMany({
                where: { id: { in: saleIds } },
                select: { id: true, channel: true, passengerId: true },
              })
            : [];
        const saleMap = new Map(sales.map((s) => [s.id, s]));

        return rows.map((b) => {
          const sale = saleMap.get(b.saleId);
          return {
            id: b.id,
            departureId: b.departureId,
            saleId: b.saleId,
            saleChannel: sale?.channel === "QR_BALANCE" ? "QR_BALANCE" : "TICKET_OFFICE",
            passengerId: b.passengerId ?? sale?.passengerId ?? null,
            seatNumber: b.seatNumber,
            amountCharged: b.amountCharged.toString(),
            status: b.status as DepartureBoardingForCancel["status"],
          };
        });
      },

      markBoardingCancelled: async (
        tx: unknown,
        params: MarkBoardingCancelledParams,
      ): Promise<void> => {
        const client = asTx(tx, this.prisma);
        const cancelledAt = params.cancelledAt ?? new Date();
        const cancelledById = params.cancelledById || null;
        const refundMethod = params.refundMethod ?? "NONE";
        const refundedAmount =
          refundMethod === "NONE" ? Money.zero() : Money.fromPesos(params.refundedAmount ?? "0.00");
        const refundCashShiftId =
          refundMethod === "CASH"
            ? await resolveRefundCashShiftInTx(client, {
                actorUserId: cancelledById,
                actorDeviceId: params.actorDeviceId ?? null,
                at: cancelledAt,
              })
            : null;
        await recordBoardingCancellation(
          client,
          {
            boardingId: params.boardingId,
            cancelReason: params.cancelReason,
            cancelledAt,
            cancelledById,
            refundMethod,
            refundedAmount,
            refundCashShiftId,
          },
          { requireBoarded: false },
        );
      },

      creditWalletRefund: async (tx: unknown, input: RefundPassengerInput): Promise<void> => {
        const client = asTx(tx, this.prisma);
        const wallet = await client.wallet.findUnique({
          where: { userId: input.passengerId },
        });
        if (!wallet) {
          throw new DomainError(
            "WALLET_NOT_FOUND",
            "No se encontró el monedero del pasajero para reembolsar.",
          );
        }

        const currentBalance = Money.fromPesos(wallet.balance);
        const refundAmount = Money.fromPesos(input.amountPesos);
        const nextBalance = currentBalance.add(refundAmount);

        const updatedWallet = await client.wallet.updateMany({
          where: {
            id: wallet.id,
            version: wallet.version,
          },
          data: {
            balance: nextBalance.toDecimalString(),
            version: { increment: 1 },
          },
        });

        if (updatedWallet.count === 0) {
          throw new DomainError(
            "WALLET_CONFLICT",
            "Conflicto de concurrencia al actualizar el monedero durante el reembolso.",
          );
        }

        await client.walletTransaction.create({
          data: {
            walletId: wallet.id,
            type: "REFUND",
            amount: refundAmount.toDecimalString(),
            balanceAfter: nextBalance.toDecimalString(),
            saleId: input.saleId,
            performedById: input.performedById || null,
            reason: input.reason,
          },
        });
      },

      recordCashRefund: async (tx: unknown, input: CashRefundRecordInput): Promise<void> => {
        const client = asTx(tx, this.prisma);
        await client.auditLog.create({
          data: {
            userId: input.performedById || null,
            action: "CASH_REFUND_READY",
            entity: "boardings",
            entityId: input.boardingId,
            details: {
              boardingId: input.boardingId,
              saleId: input.saleId,
              departureId: input.departureId,
              passengerId: input.passengerId,
              seatNumber: input.seatNumber,
              amount: input.amountPesos,
              refundMethod: "CASH_BOX",
              reason: input.reason,
            },
          },
        });
      },

      createNotification: async (tx: unknown, input: CreateNotificationInput): Promise<boolean> => {
        const client = asTx(tx, this.prisma);
        const created = await createNotificationIfEnabledInTx(client, {
          userId: input.userId,
          draft: {
            type: input.type,
            title: input.title,
            body: input.body,
          },
        });
        return created !== null;
      },

      markDepartureFinished: async (
        tx: unknown,
        params: {
          departureId: string;
          finishedAt: Date;
          actorUserId: string;
        },
      ): Promise<DepartureRecord> => {
        const client = asTx(tx, this.prisma);
        const updated = await client.departure.updateMany({
          where: {
            id: params.departureId,
            status: "IN_TRANSIT",
          },
          data: {
            status: "FINISHED",
            queuePosition: null,
            arrivedAt: params.finishedAt,
            finishedById: params.actorUserId,
            version: { increment: 1 },
          },
        });
        if (updated.count === 0) {
          throw new DomainError(
            "DEPARTURE_CONFLICT",
            "No se pudo marcar el viaje como finalizado.",
          );
        }
        const record = await this.findDepartureByIdWithClient(client, params.departureId);
        if (!record) {
          throw new DomainError("DEPARTURE_NOT_FOUND", "No se encontró la salida finalizada.");
        }
        return record;
      },

      createReturnQueuedDeparture: async (
        tx: unknown,
        data: CreateDepartureData,
      ): Promise<DepartureRecord> => {
        const client = asTx(tx, this.prisma);
        const created = await client.departure.create({
          data: {
            vesselId: data.vesselId,
            vesselKind: data.vesselKind,
            driverId: data.driverId,
            originDockId: data.originDockId,
            destinationDockId: data.destinationDockId,
            status: data.status,
            queuePosition: data.queuePosition,
            passengerCapacity: data.passengerCapacity,
            returnOfId: data.returnOfId ?? null,
            arrivalConfirmedAt: data.arrivalConfirmedAt ?? null,
            arrivalConfirmedById: data.arrivalConfirmedById ?? null,
            boardingStartedAt: data.boardingStartedAt,
            vehicleCapacity: {
              create: data.vehicleCapacities.map((vc) => ({
                space: vc.space,
                capacity: vc.capacity,
                occupied: 0,
              })),
            },
          },
          include: departureInclude,
        });
        return toDepartureRecord(created);
      },

      lockDockQueue: async (tx: unknown, dockId: string, vesselKind?: VesselKind) => {
        const client = asTx(tx, this.prisma) as Prisma.TransactionClient;
        await lockDock(client, dockId);
        const kindFilter = vesselKind ? { vesselKind } : {};
        const [boarding, queued] = await Promise.all([
          client.departure.count({
            where: { originDockId: dockId, status: "BOARDING", ...kindFilter },
          }),
          client.departure.aggregate({
            where: { originDockId: dockId, status: "QUEUED", ...kindFilter },
            _count: { _all: true },
            _max: { queuePosition: true },
          }),
        ]);
        return {
          hasBoarding: boarding > 0,
          queuedCount: queued._count._all,
          maxQueuePosition: queued._max.queuePosition ?? 0,
        };
      },

      startQueueHead: async (
        tx: unknown,
        dockId: string,
        startedAt: Date,
        vesselKind?: VesselKind,
      ) => {
        const client = asTx(tx, this.prisma);
        const kindFilter = vesselKind ? { vesselKind } : {};
        const queued = await client.departure.findMany({
          where: { originDockId: dockId, status: "QUEUED", ...kindFilter },
          orderBy: [{ queuePosition: "asc" }, { createdAt: "asc" }],
          select: { id: true, arrivalConfirmedAt: true },
        });
        const head = queued.find((item) => item.arrivalConfirmedAt !== null);
        if (!head) return null;
        await client.departure.update({
          where: { id: head.id },
          data: {
            status: "BOARDING",
            queuePosition: null,
            boardingStartedAt: startedAt,
            queueExitRequestedAt: null,
            queueExitRequestedById: null,
            version: { increment: 1 },
          },
        });
        const rest = queued.filter((item) => item.id !== head.id);
        for (const [index, item] of rest.entries()) {
          await client.departure.update({
            where: { id: item.id },
            data: { queuePosition: index + 1 },
          });
        }
        return this.findDepartureByIdWithClient(client, head.id);
      },

      recordAudit: async (tx: unknown, entry: AuditEntry) => {
        const client = asTx(tx, this.prisma);
        await client.auditLog.create({ data: auditLogData(entry) });
      },
    };
  }

  private async findDepartureByIdWithClient(
    client: TxClient,
    departureId: string,
  ): Promise<DepartureRecord | null> {
    const row = await client.departure.findUnique({
      where: { id: departureId },
      include: departureInclude,
    });
    return row ? toDepartureRecord(row) : null;
  }

  async findDockById(dockId: string): Promise<DockSummary | null> {
    return this.prisma.dock.findUnique({
      where: { id: dockId },
      select: { id: true, code: true, name: true },
    });
  }

  async listDocks(): Promise<DockSummary[]> {
    return this.prisma.dock.findMany({
      orderBy: { code: "asc" },
      select: { id: true, code: true, name: true },
    });
  }

  async findEligibleVessel(vesselId: string): Promise<EligibleVessel | null> {
    const vessel = await this.prisma.vessel.findUnique({
      where: { id: vesselId },
      include: {
        drivers: {
          where: { unassignedAt: null },
          orderBy: { assignedAt: "desc" },
          select: { driverId: true, activeSince: true },
        },
        vehicleCapacity: {
          orderBy: { space: "asc" },
          select: { space: true, capacity: true },
        },
      },
    });
    if (!vessel) return null;
    const activeDriver = vessel.drivers.find((d) => d.activeSince !== null) ?? vessel.drivers[0];
    return {
      id: vessel.id,
      code: vessel.code,
      name: vessel.name,
      kind: vessel.kind as VesselKind,
      status: vessel.status,
      passengerCapacity: vessel.passengerCapacity,
      activeDriverId: activeDriver?.driverId ?? null,
      vehicleCapacities: vessel.vehicleCapacity,
    };
  }

  async listEligibleVessels(): Promise<EligibleVessel[]> {
    const vessels = await this.prisma.vessel.findMany({
      where: { status: "ACTIVE" },
      orderBy: { code: "asc" },
      include: {
        drivers: {
          where: { unassignedAt: null },
          orderBy: { assignedAt: "desc" },
          select: { driverId: true, activeSince: true },
        },
        vehicleCapacity: {
          orderBy: { space: "asc" },
          select: { space: true, capacity: true },
        },
      },
    });
    return vessels.map((vessel) => {
      const activeDriver = vessel.drivers.find((d) => d.activeSince !== null) ?? vessel.drivers[0];
      return {
        id: vessel.id,
        code: vessel.code,
        name: vessel.name,
        kind: vessel.kind as VesselKind,
        status: vessel.status,
        passengerCapacity: vessel.passengerCapacity,
        activeDriverId: activeDriver?.driverId ?? null,
        vehicleCapacities: vessel.vehicleCapacity,
      };
    });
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

  async listDeparturesByDock(dockId: string): Promise<DepartureRecord[]> {
    const rows = await this.prisma.departure.findMany({
      where: {
        originDockId: dockId,
        status: { in: ACTIVE_DEPARTURE_STATUSES },
      },
      orderBy: [{ queuePosition: "asc" }, { createdAt: "asc" }],
      include: departureInclude,
    });
    return rows.map(toDepartureRecord);
  }

  async findActiveDepartureByVessel(vesselId: string): Promise<DepartureRecord | null> {
    const row = await this.prisma.departure.findFirst({
      where: {
        vesselId,
        status: { in: ACTIVE_DEPARTURE_STATUSES },
      },
      orderBy: { createdAt: "desc" },
      include: departureInclude,
    });
    return row ? toDepartureRecord(row) : null;
  }

  async findDepartureById(departureId: string): Promise<DepartureRecord | null> {
    const row = await this.prisma.departure.findUnique({
      where: { id: departureId },
      include: departureInclude,
    });
    return row ? toDepartureRecord(row) : null;
  }

  async findActiveBoardingByDock(
    dockId: string,
    vesselKind?: VesselKind,
  ): Promise<DepartureRecord | null> {
    const row = await this.prisma.departure.findFirst({
      where: {
        originDockId: dockId,
        status: "BOARDING",
        ...(vesselKind ? { vesselKind } : {}),
      },
      include: departureInclude,
    });
    return row ? toDepartureRecord(row) : null;
  }

  async createDeparture(data: CreateDepartureData): Promise<DepartureRecord> {
    const created = await this.prisma.$transaction(async (tx) => {
      await lockDock(tx, data.originDockId);
      const existingBoarding = await tx.departure.findFirst({
        where: {
          originDockId: data.originDockId,
          vesselKind: data.vesselKind,
          status: "BOARDING",
        },
        select: { id: true },
      });
      if (data.status === "BOARDING" && existingBoarding) {
        throw new DomainError(
          "BOARDING_ALREADY_ACTIVE",
          "Ya existe una salida de este tipo abordando en este muelle.",
        );
      }
      return tx.departure.create({
        data: {
          vesselId: data.vesselId,
          vesselKind: data.vesselKind,
          driverId: data.driverId,
          originDockId: data.originDockId,
          destinationDockId: data.destinationDockId,
          status: data.status,
          queuePosition: data.queuePosition,
          passengerCapacity: data.passengerCapacity,
          returnOfId: data.returnOfId ?? null,
          arrivalConfirmedAt: data.arrivalConfirmedAt ?? null,
          arrivalConfirmedById: data.arrivalConfirmedById ?? null,
          boardingStartedAt: data.boardingStartedAt,
          vehicleCapacity:
            data.vehicleCapacities.length > 0
              ? {
                  create: data.vehicleCapacities.map((vc) => ({
                    space: vc.space,
                    capacity: vc.capacity,
                    occupied: 0,
                  })),
                }
              : undefined,
        },
        include: departureInclude,
      });
    });
    return toDepartureRecord(created);
  }

  async enqueueDepartureInTx(params: {
    vesselId: string;
    vesselKind: VesselKind;
    driverId: string | null;
    originDockId: string;
    destinationDockId: string;
    passengerCapacity: number;
    vehicleCapacities: Array<{ space: VehicleSpace; capacity: number }>;
    startedAt: Date;
    confirmedById: string;
  }): Promise<DepartureRecord> {
    const created = await this.prisma.$transaction(async (tx) => {
      await lockDock(tx, params.originDockId);

      const activeVessel = await tx.departure.findFirst({
        where: {
          vesselId: params.vesselId,
          status: { in: ACTIVE_DEPARTURE_STATUSES },
        },
        select: { id: true },
      });
      if (activeVessel) {
        throw new DomainError(
          "VESSEL_ALREADY_IN_OPERATION",
          "La embarcación ya tiene una salida activa o en fila en algún muelle.",
        );
      }

      const [activeBoarding, confirmedQueuedCount, queuedAgg] = await Promise.all([
        tx.departure.findFirst({
          where: {
            originDockId: params.originDockId,
            vesselKind: params.vesselKind,
            status: "BOARDING",
          },
          select: { id: true },
        }),
        tx.departure.count({
          where: {
            originDockId: params.originDockId,
            vesselKind: params.vesselKind,
            status: "QUEUED",
            arrivalConfirmedAt: { not: null },
          },
        }),
        tx.departure.aggregate({
          where: {
            originDockId: params.originDockId,
            vesselKind: params.vesselKind,
            status: "QUEUED",
          },
          _max: { queuePosition: true },
        }),
      ]);

      const shouldStartBoarding = !activeBoarding && confirmedQueuedCount === 0;
      const nextPosition = shouldStartBoarding ? null : (queuedAgg._max.queuePosition ?? 0) + 1;

      return tx.departure.create({
        data: {
          vesselId: params.vesselId,
          vesselKind: params.vesselKind,
          driverId: params.driverId,
          originDockId: params.originDockId,
          destinationDockId: params.destinationDockId,
          status: shouldStartBoarding ? "BOARDING" : "QUEUED",
          queuePosition: nextPosition,
          passengerCapacity: params.passengerCapacity,
          arrivalConfirmedAt: params.startedAt,
          arrivalConfirmedById: params.confirmedById,
          boardingStartedAt: shouldStartBoarding ? params.startedAt : null,
          vehicleCapacity:
            params.vehicleCapacities.length > 0
              ? {
                  create: params.vehicleCapacities.map((vc) => ({
                    space: vc.space,
                    capacity: vc.capacity,
                    occupied: 0,
                  })),
                }
              : undefined,
        },
        include: departureInclude,
      });
    });

    return toDepartureRecord(created);
  }

  async declareDriverDockInTx(params: {
    driverId: string;
    vesselId: string;
    vesselKind: VesselKind;
    dockId: string;
    destinationDockId: string;
    passengerCapacity: number;
    vehicleCapacities: Array<{ space: VehicleSpace; capacity: number }>;
    declaredAt: Date;
  }): Promise<{ departure: DepartureRecord; cancelledPreviousId: string | null }> {
    return this.prisma.$transaction(async (tx) => {
      // Orden determinista para evitar interbloqueos entre dos muelles.
      const docksToLock = [params.dockId, params.destinationDockId].sort();
      for (const id of docksToLock) {
        await lockDock(tx, id);
      }

      const active = await tx.departure.findFirst({
        where: {
          vesselId: params.vesselId,
          status: { in: ACTIVE_DEPARTURE_STATUSES },
        },
        select: {
          id: true,
          status: true,
          originDockId: true,
          vesselKind: true,
          version: true,
          arrivalConfirmedAt: true,
          originDock: { select: { name: true } },
        },
      });

      let cancelledPreviousId: string | null = null;
      if (active) {
        if (active.status !== "QUEUED") {
          throw new DomainError(
            "VESSEL_BUSY",
            "La embarcación ya está abordando o en tránsito; no puedes cambiar de muelle ahora.",
          );
        }
        if (active.arrivalConfirmedAt !== null) {
          throw new DomainError(
            "QUEUE_EXIT_REQUIRED",
            `Ya estás en la fila de ${active.originDock.name}. Solicita al administrador salir de la fila.`,
          );
        }
        if (active.originDockId === params.dockId) {
          throw new DomainError(
            "ALREADY_AT_DOCK",
            "Tu embarcación ya está registrada en este muelle.",
          );
        }

        await tx.$executeRaw`SELECT id FROM departures WHERE id = ${active.id}::uuid FOR UPDATE`;
        const reservedCount = await tx.boarding.count({
          where: { departureId: active.id, status: "BOARDED" },
        });
        if (reservedCount > 0) {
          throw new DomainError(
            "DEPARTURE_HAS_RESERVATIONS",
            `Tu lancha tiene ${reservedCount} ${reservedCount === 1 ? "pasajero" : "pasajeros"} con lugar apartado. Pide al administrador que cancele la salida para reembolsarles.`,
          );
        }

        // Vuelta vacía: cancela su lugar en el otro muelle y reordena esa fila por tipo.
        const cancelled = await tx.departure.updateMany({
          where: { id: active.id, status: "QUEUED", version: active.version },
          data: {
            status: "CANCELLED",
            queuePosition: null,
            cancelReason: "El chofer cambió de muelle",
            version: { increment: 1 },
          },
        });
        if (cancelled.count === 0) {
          throw new DomainError(
            "CONCURRENT_DEPARTURE_UPDATE",
            "El estado de la salida cambió al intentar cambiar de muelle. Intenta de nuevo.",
          );
        }
        cancelledPreviousId = active.id;

        const remainingPrev = await tx.departure.findMany({
          where: {
            originDockId: active.originDockId,
            vesselKind: active.vesselKind,
            status: "QUEUED",
          },
          orderBy: [{ queuePosition: "asc" }, { createdAt: "asc" }],
          select: { id: true },
        });
        for (const [index, item] of remainingPrev.entries()) {
          await tx.departure.update({
            where: { id: item.id },
            data: { queuePosition: index + 1 },
          });
        }
      }

      const queuedAgg = await tx.departure.aggregate({
        where: {
          originDockId: params.dockId,
          vesselKind: params.vesselKind,
          status: "QUEUED",
        },
        _max: { queuePosition: true },
      });
      const nextPosition = (queuedAgg._max.queuePosition ?? 0) + 1;

      const created = await tx.departure.create({
        data: {
          vesselId: params.vesselId,
          vesselKind: params.vesselKind,
          driverId: params.driverId,
          originDockId: params.dockId,
          destinationDockId: params.destinationDockId,
          status: "QUEUED",
          queuePosition: nextPosition,
          passengerCapacity: params.passengerCapacity,
          arrivalConfirmedAt: null,
          arrivalConfirmedById: null,
          boardingStartedAt: null,
          vehicleCapacity:
            params.vehicleCapacities.length > 0
              ? {
                  create: params.vehicleCapacities.map((vc) => ({
                    space: vc.space,
                    capacity: vc.capacity,
                    occupied: 0,
                  })),
                }
              : undefined,
        },
        include: departureInclude,
      });

      await tx.auditLog.create({
        data: auditLogData({
          userId: params.driverId,
          action: "DRIVER_DOCK_DECLARED",
          entity: "departures",
          entityId: created.id,
          details: {
            vesselId: params.vesselId,
            vesselKind: params.vesselKind,
            originDockId: params.dockId,
            destinationDockId: params.destinationDockId,
            queuePosition: nextPosition,
            cancelledPreviousId,
            declaredAt: params.declaredAt.toISOString(),
          },
        }),
      });

      return { departure: toDepartureRecord(created), cancelledPreviousId };
    });
  }

  async confirmArrivalInTx(params: {
    departureId: string;
    dockId: string;
    actorUserId: string;
    confirmedAt: Date;
  }): Promise<{ departure: DepartureRecord; openedBoarding: boolean }> {
    return this.prisma.$transaction(async (tx) => {
      await lockDock(tx, params.dockId);

      const current = await tx.departure.findUnique({
        where: { id: params.departureId },
      });
      if (!current) {
        throw new DomainError("DEPARTURE_NOT_FOUND", "No se encontró la salida indicada.");
      }
      if (current.originDockId !== params.dockId) {
        throw new DomainError(
          "DOCK_ACCESS_DENIED",
          "Solo el administrador del muelle de origen puede confirmar esta llegada.",
        );
      }
      if (current.status !== "QUEUED") {
        throw new DomainError(
          "INVALID_DEPARTURE_STATE",
          "Solo se puede confirmar la llegada de una embarcación en fila.",
        );
      }
      if (current.arrivalConfirmedAt !== null) {
        throw new DomainError(
          "ARRIVAL_ALREADY_CONFIRMED",
          "La llegada de esta embarcación ya fue confirmada.",
        );
      }

      const [activeBoarding, otherConfirmedQueued] = await Promise.all([
        tx.departure.findFirst({
          where: {
            originDockId: params.dockId,
            vesselKind: current.vesselKind,
            status: "BOARDING",
          },
          select: { id: true },
        }),
        tx.departure.count({
          where: {
            originDockId: params.dockId,
            vesselKind: current.vesselKind,
            status: "QUEUED",
            arrivalConfirmedAt: { not: null },
            id: { not: current.id },
          },
        }),
      ]);

      const shouldOpenBoarding = !activeBoarding && otherConfirmedQueued === 0;

      const updatedCount = await tx.departure.updateMany({
        where: {
          id: current.id,
          status: "QUEUED",
          arrivalConfirmedAt: null,
          version: current.version,
        },
        data: {
          arrivalConfirmedAt: params.confirmedAt,
          arrivalConfirmedById: params.actorUserId,
          ...(shouldOpenBoarding
            ? {
                status: "BOARDING",
                queuePosition: null,
                boardingStartedAt: params.confirmedAt,
              }
            : {}),
          version: { increment: 1 },
        },
      });

      if (updatedCount.count === 0) {
        throw new DomainError(
          "CONCURRENT_DEPARTURE_UPDATE",
          "Otro administrador ya confirmó o modificó esta llegada.",
        );
      }

      if (shouldOpenBoarding) {
        const remaining = await tx.departure.findMany({
          where: {
            originDockId: params.dockId,
            vesselKind: current.vesselKind,
            status: "QUEUED",
          },
          orderBy: [{ queuePosition: "asc" }, { createdAt: "asc" }],
          select: { id: true },
        });
        for (const [index, item] of remaining.entries()) {
          await tx.departure.update({
            where: { id: item.id },
            data: { queuePosition: index + 1 },
          });
        }
      }

      const refreshed = await this.findDepartureByIdWithClient(tx, current.id);
      if (!refreshed) {
        throw new DomainError("DEPARTURE_NOT_FOUND", "No se encontró la salida confirmada.");
      }

      await tx.auditLog.create({
        data: auditLogData({
          userId: params.actorUserId,
          action: "DEPARTURE_ARRIVAL_CONFIRMED",
          entity: "departures",
          entityId: refreshed.id,
          details: {
            dockId: params.dockId,
            vesselId: refreshed.vesselId,
            vesselKind: refreshed.vesselKind,
            openedBoarding: shouldOpenBoarding,
            confirmedAt: params.confirmedAt.toISOString(),
          },
        }),
      });

      if (shouldOpenBoarding) {
        await tx.auditLog.create({
          data: auditLogData({
            userId: params.actorUserId,
            action: "DEPARTURE_BOARDING_STARTED",
            entity: "departures",
            entityId: refreshed.id,
            details: {
              dockId: params.dockId,
              vesselId: refreshed.vesselId,
              vesselKind: refreshed.vesselKind,
              startedAt: params.confirmedAt.toISOString(),
            },
          }),
        });
      }

      return { departure: refreshed, openedBoarding: shouldOpenBoarding };
    });
  }

  async rejectArrivalInTx(params: {
    departureId: string;
    dockId: string;
    actorUserId: string;
    reason: string;
    rejectedAt: Date;
  }): Promise<DepartureRecord> {
    return this.prisma.$transaction(async (tx) => {
      await lockDock(tx, params.dockId);

      const current = await tx.departure.findUnique({
        where: { id: params.departureId },
      });
      if (!current) {
        throw new DomainError("DEPARTURE_NOT_FOUND", "No se encontró la salida indicada.");
      }
      if (current.originDockId !== params.dockId) {
        throw new DomainError(
          "DOCK_ACCESS_DENIED",
          "Solo el administrador del muelle de origen puede rechazar esta llegada.",
        );
      }
      if (current.status !== "QUEUED" || current.arrivalConfirmedAt !== null) {
        throw new DomainError(
          "INVALID_DEPARTURE_STATE",
          "Esta llegada ya fue atendida o ya no está pendiente de confirmación.",
        );
      }

      const updatedCount = await tx.departure.updateMany({
        where: {
          id: current.id,
          status: "QUEUED",
          arrivalConfirmedAt: null,
          version: current.version,
        },
        data: {
          status: "CANCELLED",
          queuePosition: null,
          cancelReason: params.reason,
          version: { increment: 1 },
        },
      });

      if (updatedCount.count === 0) {
        throw new DomainError(
          "CONCURRENT_DEPARTURE_UPDATE",
          "Otro administrador ya atendió esta llegada.",
        );
      }

      const remaining = await tx.departure.findMany({
        where: {
          originDockId: params.dockId,
          vesselKind: current.vesselKind,
          status: "QUEUED",
        },
        orderBy: [{ queuePosition: "asc" }, { createdAt: "asc" }],
        select: { id: true },
      });
      for (const [index, item] of remaining.entries()) {
        await tx.departure.update({
          where: { id: item.id },
          data: { queuePosition: index + 1 },
        });
      }

      const refreshed = await this.findDepartureByIdWithClient(tx, current.id);
      if (!refreshed) {
        throw new DomainError("DEPARTURE_NOT_FOUND", "No se encontró la salida rechazada.");
      }

      await tx.auditLog.create({
        data: auditLogData({
          userId: params.actorUserId,
          action: "DEPARTURE_ARRIVAL_REJECTED",
          entity: "departures",
          entityId: refreshed.id,
          details: {
            dockId: params.dockId,
            vesselId: refreshed.vesselId,
            vesselKind: refreshed.vesselKind,
            reason: params.reason,
            rejectedAt: params.rejectedAt.toISOString(),
          },
        }),
      });

      return refreshed;
    });
  }

  async startNextBoardingInTx(params: {
    dockId: string;
    vesselKind: VesselKind;
    startedAt: Date;
    pickNext: (queued: DepartureRecord[]) => DepartureRecord | null;
    reorderRemaining: (
      remaining: DepartureRecord[],
    ) => Array<{ id: string; queuePosition: number }>;
  }): Promise<DepartureRecord | null> {
    return this.prisma.$transaction(async (tx) => {
      await lockDock(tx, params.dockId);

      const currentBoarding = await tx.departure.findFirst({
        where: {
          originDockId: params.dockId,
          vesselKind: params.vesselKind,
          status: "BOARDING",
        },
        select: { id: true },
      });
      if (currentBoarding) {
        return null;
      }

      const queuedRows = await tx.departure.findMany({
        where: {
          originDockId: params.dockId,
          vesselKind: params.vesselKind,
          status: "QUEUED",
        },
        orderBy: [{ queuePosition: "asc" }, { createdAt: "asc" }],
        include: departureInclude,
      });

      const queued = queuedRows.map(toDepartureRecord);
      const next = params.pickNext(queued);
      if (!next) {
        return null;
      }

      const updated = await tx.departure.update({
        where: { id: next.id },
        data: {
          status: "BOARDING",
          queuePosition: null,
          boardingStartedAt: params.startedAt,
          queueExitRequestedAt: null,
          queueExitRequestedById: null,
          version: { increment: 1 },
        },
        include: departureInclude,
      });

      const remaining = queued.filter((item) => item.id !== next.id);
      if (remaining.length > 0) {
        const reordered = params.reorderRemaining(remaining);
        for (const item of reordered) {
          await tx.departure.updateMany({
            where: {
              id: item.id,
              originDockId: params.dockId,
              vesselKind: params.vesselKind,
              status: "QUEUED",
            },
            data: { queuePosition: item.queuePosition, version: { increment: 1 } },
          });
        }
      }

      return toDepartureRecord(updated);
    });
  }

  async reopenBoardingInTx(params: {
    departureId: string;
    dockId: string;
    actorUserId: string;
    reopenedAt: Date;
    assess: (input: AssessReopenBoardingInput) => ReopenBoardingDecision;
    confirmSeatRelease?: boolean;
  }): Promise<ReopenBoardingResult> {
    return this.prisma.$transaction(
      async (tx) => {
        await lockDock(tx, params.dockId);

        const lockedRows = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM departures WHERE id = ${params.departureId}::uuid FOR UPDATE
        `;
        if (lockedRows.length === 0) {
          throw new DomainError("DEPARTURE_NOT_FOUND", "No se encontró la salida indicada.");
        }

        const current = await tx.departure.findUnique({
          where: { id: params.departureId },
        });
        if (!current) {
          throw new DomainError("DEPARTURE_NOT_FOUND", "No se encontró la salida indicada.");
        }
        if (current.originDockId !== params.dockId) {
          throw new DomainError(
            "DOCK_ACCESS_DENIED",
            "Debes tener un muelle asignado y solo puedes operar salidas de tu muelle.",
          );
        }
        if (params.confirmSeatRelease) {
          if (current.vesselKind !== "BOAT") {
            throw new DomainError(
              "FERRY_NOT_ALLOWED",
              "El aviso de asiento libre solo aplica a lanchas.",
            );
          }
          if (current.seatReleaseRequestedAt === null) {
            throw new DomainError(
              "SEAT_RELEASE_NOT_REQUESTED",
              "Esta salida no tiene un aviso de asiento libre pendiente.",
            );
          }
        }

        const otherBoardingRow = await tx.departure.findFirst({
          where: {
            originDockId: params.dockId,
            vesselKind: current.vesselKind,
            status: "BOARDING",
            id: { not: current.id },
          },
          select: {
            id: true,
            vesselId: true,
            occupiedSeats: true,
            version: true,
            vessel: { select: { name: true, code: true } },
          },
        });

        let otherBoarding: AssessReopenBoardingInput["otherBoarding"] = null;
        if (otherBoardingRow) {
          await tx.$queryRaw`
            SELECT id FROM departures WHERE id = ${otherBoardingRow.id}::uuid FOR UPDATE
          `;
          const freshOther = await tx.departure.findUnique({
            where: { id: otherBoardingRow.id },
            select: { occupiedSeats: true, status: true },
          });
          if (freshOther && freshOther.status === "BOARDING") {
            const boardedCount = await tx.boarding.count({
              where: { departureId: otherBoardingRow.id, status: "BOARDED" },
            });
            otherBoarding = {
              id: otherBoardingRow.id,
              vesselName: otherBoardingRow.vessel.name,
              vesselCode: otherBoardingRow.vessel.code,
              passengerCount: Math.max(freshOther.occupiedSeats, boardedCount),
            };
          }
        }

        const decision = params.assess({
          departure: {
            status: current.status as DepartureStatus,
            occupiedSeats: current.occupiedSeats,
            passengerCapacity: current.passengerCapacity,
          },
          otherBoarding,
        });

        if (decision.demoteDepartureId && otherBoardingRow) {
          const existingQueued = await tx.departure.findMany({
            where: {
              originDockId: params.dockId,
              vesselKind: current.vesselKind,
              status: "QUEUED",
              id: { not: decision.demoteDepartureId },
            },
            orderBy: [{ queuePosition: "asc" }, { createdAt: "asc" }],
            select: { id: true },
          });

          const demotedCount = await tx.departure.updateMany({
            where: {
              id: decision.demoteDepartureId,
              status: "BOARDING",
            },
            data: {
              status: "QUEUED",
              queuePosition: 1,
              boardingStartedAt: null,
              startRequestedAt: null,
              startRequestedById: null,
              version: { increment: 1 },
            },
          });
          if (demotedCount.count === 0) {
            throw new DomainError(
              "CONCURRENT_DEPARTURE_UPDATE",
              "El estado de la salida que estaba abordando cambió de forma concurrente.",
            );
          }

          for (const item of requeueAtFront(existingQueued)) {
            await tx.departure.update({
              where: { id: item.id },
              data: { queuePosition: item.queuePosition, version: { increment: 1 } },
            });
          }
        }

        const reopenedCount = await tx.departure.updateMany({
          where: {
            id: current.id,
            status: "BOARDING_CLOSED",
            version: current.version,
          },
          data: {
            status: "BOARDING",
            boardingClosedAt: null,
            queuePosition: null,
            startRequestedAt: null,
            startRequestedById: null,
            seatReleaseRequestedAt: null,
            seatReleaseRequestedById: null,
            version: { increment: 1 },
          },
        });
        if (reopenedCount.count === 0) {
          throw new DomainError(
            "CONCURRENT_DEPARTURE_UPDATE",
            "El estado de la salida cambió de forma concurrente al intentar reabrir el abordaje.",
          );
        }

        const reopened = await this.findDepartureByIdWithClient(tx, current.id);
        if (!reopened) {
          throw new DomainError("DEPARTURE_NOT_FOUND", "No se encontró la salida reabierta.");
        }

        const demoted = decision.demoteDepartureId
          ? await this.findDepartureByIdWithClient(tx, decision.demoteDepartureId)
          : null;

        await tx.auditLog.create({
          data: auditLogData({
            userId: params.actorUserId,
            action: "DEPARTURE_BOARDING_REOPENED",
            entity: "departures",
            entityId: reopened.id,
            details: {
              dockId: params.dockId,
              vesselId: reopened.vesselId,
              vesselKind: reopened.vesselKind,
              occupiedSeats: reopened.occupiedSeats,
              passengerCapacity: reopened.passengerCapacity,
              demotedDepartureId: demoted?.id ?? null,
              reopenedAt: params.reopenedAt.toISOString(),
            },
          }),
        });

        if (demoted) {
          await tx.auditLog.create({
            data: auditLogData({
              userId: params.actorUserId,
              action: "DEPARTURE_BOARDING_RETURNED_TO_QUEUE",
              entity: "departures",
              entityId: demoted.id,
              details: {
                dockId: params.dockId,
                vesselId: demoted.vesselId,
                reopenedDepartureId: reopened.id,
                queuePosition: 1,
              },
            }),
          });
        }

        if (params.confirmSeatRelease) {
          await tx.auditLog.create({
            data: auditLogData({
              userId: params.actorUserId,
              action: "SEAT_RELEASE_CONFIRMED",
              entity: "departures",
              entityId: reopened.id,
              details: {
                dockId: params.dockId,
                vesselId: reopened.vesselId,
                requestedBy: current.seatReleaseRequestedById,
                occupiedSeats: reopened.occupiedSeats,
                passengerCapacity: reopened.passengerCapacity,
                demotedDepartureId: demoted?.id ?? null,
                confirmedAt: params.reopenedAt.toISOString(),
              },
            }),
          });
        }

        return {
          reopened,
          demoted,
          demotedVesselCode: demoted && otherBoardingRow ? otherBoardingRow.vessel.code : null,
        };
      },
      { maxWait: 10_000 },
    );
  }

  async rejectSeatReleaseInTx(params: {
    departureId: string;
    dockId: string;
    actorUserId: string;
    reason: string;
    rejectedAt: Date;
  }): Promise<DepartureRecord> {
    return this.prisma.$transaction(async (tx) => {
      await lockDock(tx, params.dockId);

      const current = await tx.departure.findUnique({ where: { id: params.departureId } });
      if (!current) {
        throw new DomainError("DEPARTURE_NOT_FOUND", "No se encontró la salida indicada.");
      }
      if (current.originDockId !== params.dockId) {
        throw new DomainError(
          "DOCK_ACCESS_DENIED",
          "Solo el administrador del muelle de origen puede rechazar este aviso.",
        );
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

      const updated = await this.findDepartureByIdWithClient(tx, current.id);
      if (!updated) {
        throw new DomainError("DEPARTURE_NOT_FOUND", "No se encontró la salida tras rechazar.");
      }

      await tx.auditLog.create({
        data: auditLogData({
          userId: params.actorUserId,
          action: "SEAT_RELEASE_REJECTED",
          entity: "departures",
          entityId: updated.id,
          details: {
            reason: params.reason,
            requestedBy: current.seatReleaseRequestedById,
            rejectedBy: params.actorUserId,
            vesselId: updated.vesselId,
            originDockId: updated.originDockId,
            rejectedAt: params.rejectedAt.toISOString(),
          },
        }),
      });

      return updated;
    });
  }

  async confirmQueueExitInTx(params: {
    departureId: string;
    dockId: string;
    actorUserId: string;
    actorDeviceId?: string | null;
    confirmedAt: Date;
  }): Promise<ConfirmQueueExitResult> {
    const cancelReason = "El chofer salió de la fila";
    return this.prisma.$transaction(
      async (tx) => {
        await lockDock(tx, params.dockId);

        const lockedRows = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM departures WHERE id = ${params.departureId}::uuid FOR UPDATE
        `;
        if (lockedRows.length === 0) {
          throw new DomainError("DEPARTURE_NOT_FOUND", "No se encontró la salida indicada.");
        }

        const current = await tx.departure.findUnique({ where: { id: params.departureId } });
        if (!current) {
          throw new DomainError("DEPARTURE_NOT_FOUND", "No se encontró la salida indicada.");
        }
        if (current.originDockId !== params.dockId) {
          throw new DomainError(
            "DOCK_ACCESS_DENIED",
            "Debes tener un muelle asignado y solo puedes operar salidas de tu muelle.",
          );
        }
        if (current.status !== "QUEUED") {
          throw new DomainError(
            "INVALID_DEPARTURE_STATE",
            "La salida ya no está formada en la fila.",
          );
        }
        if (current.arrivalConfirmedAt === null) {
          throw new DomainError(
            "ARRIVAL_NOT_CONFIRMED",
            "La llegada de esta embarcación aún no está confirmada.",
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
            status: "CANCELLED",
            queuePosition: null,
            cancelReason,
            queueExitRequestedAt: null,
            queueExitRequestedById: null,
            seatReleaseRequestedAt: null,
            seatReleaseRequestedById: null,
            version: { increment: 1 },
          },
        });
        if (updatedCount.count === 0) {
          throw new DomainError(
            "CONCURRENT_DEPARTURE_UPDATE",
            "El estado de la salida cambió de forma concurrente.",
          );
        }

        const extraRefundSummaries: RefundBoardingsSummary[] = [];
        if (this.unitOfWork.cancelOtherActiveDeparturesForVessel) {
          await this.unitOfWork.cancelOtherActiveDeparturesForVessel(tx, {
            vesselId: current.vesselId,
            excludeDepartureId: current.id,
            cancelReason,
            actorUserId: params.actorUserId,
            actorDeviceId: params.actorDeviceId ?? null,
            cancelledAt: params.confirmedAt,
            onRefundSummary: (summary) => {
              extraRefundSummaries.push(summary);
            },
          });
        }

        const boardings = await this.unitOfWork.listBoardingsForDeparture(tx, current.id);
        const primaryRefundSummary = await processBoardingRefunds(
          tx,
          {
            markBoardingCancelled: this.unitOfWork.markBoardingCancelled.bind(this.unitOfWork),
            creditWalletRefund: this.unitOfWork.creditWalletRefund.bind(this.unitOfWork),
            recordCashRefund: this.unitOfWork.recordCashRefund.bind(this.unitOfWork),
            createNotification: this.unitOfWork.createNotification.bind(this.unitOfWork),
          },
          {
            boardings,
            departureId: current.id,
            reason: cancelReason,
            reasonPrefix: "Reembolso por cancelación de salida",
            notificationType: "DEPARTURE_CANCELLED",
            notificationTitle: "Salida cancelada",
            actorUserId: params.actorUserId,
            actorDeviceId: params.actorDeviceId ?? null,
            cancelledAt: params.confirmedAt,
          },
        );

        const allSummaries = [primaryRefundSummary, ...extraRefundSummaries];
        const mergedTotalRefunded = allSummaries.reduce(
          (acc, item) => acc.add(Money.fromPesos(item.totalRefundedBalance)),
          Money.zero(),
        );
        const cancelledBoardingsCount = allSummaries.reduce(
          (acc, item) => acc + item.cancelledBoardingsCount,
          0,
        );
        const refundedBalanceCount = allSummaries.reduce(
          (acc, item) => acc + item.refundedBalanceCount,
          0,
        );
        const totalRefundedBalance = mergedTotalRefunded.toDecimalString();
        const notifications = allSummaries.flatMap((item) => item.notifications);

        // Renumera la fila del muelle y tipo.
        const remaining = await tx.departure.findMany({
          where: {
            originDockId: current.originDockId,
            vesselKind: current.vesselKind,
            status: "QUEUED",
          },
          orderBy: [{ queuePosition: "asc" }, { createdAt: "asc" }],
          select: { id: true, queuePosition: true },
        });
        const reordered = reorderQueue(remaining);
        for (const item of reordered) {
          await tx.departure.update({
            where: { id: item.id },
            data: { queuePosition: item.queuePosition },
          });
        }

        const refreshed = await this.findDepartureByIdWithClient(tx, current.id);
        if (!refreshed) {
          throw new DomainError("DEPARTURE_NOT_FOUND", "No se encontró la salida tras cancelarla.");
        }

        await tx.auditLog.create({
          data: auditLogData({
            userId: params.actorUserId,
            action: "QUEUE_EXIT_CONFIRMED",
            entity: "departures",
            entityId: refreshed.id,
            details: {
              dockId: params.dockId,
              vesselId: refreshed.vesselId,
              vesselKind: refreshed.vesselKind,
              requestedBy: current.queueExitRequestedById,
              cancelReason,
              cancelledBoardingsCount,
              refundedBalanceCount,
              totalRefundedBalance,
              confirmedAt: params.confirmedAt.toISOString(),
            },
          }),
        });

        return {
          departure: refreshed,
          cancelledBoardingsCount,
          refundedBalanceCount,
          totalRefundedBalance,
          notifications,
        };
      },
      { maxWait: 10_000 },
    );
  }

  async rejectQueueExitInTx(params: {
    departureId: string;
    dockId: string;
    actorUserId: string;
    reason: string;
    rejectedAt: Date;
  }): Promise<DepartureRecord> {
    return this.prisma.$transaction(async (tx) => {
      await lockDock(tx, params.dockId);
      await tx.$executeRaw`SELECT id FROM departures WHERE id = ${params.departureId}::uuid FOR UPDATE`;

      const current = await tx.departure.findUnique({ where: { id: params.departureId } });
      if (!current) {
        throw new DomainError("DEPARTURE_NOT_FOUND", "No se encontró la salida indicada.");
      }
      if (current.originDockId !== params.dockId) {
        throw new DomainError(
          "DOCK_ACCESS_DENIED",
          "Solo el administrador del muelle de origen puede rechazar esta solicitud.",
        );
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

      const updated = await this.findDepartureByIdWithClient(tx, current.id);
      if (!updated) {
        throw new DomainError("DEPARTURE_NOT_FOUND", "No se encontró la salida tras rechazar.");
      }

      await tx.auditLog.create({
        data: auditLogData({
          userId: params.actorUserId,
          action: "QUEUE_EXIT_REJECTED",
          entity: "departures",
          entityId: updated.id,
          details: {
            reason: params.reason,
            requestedBy: current.queueExitRequestedById,
            rejectedBy: params.actorUserId,
            vesselId: updated.vesselId,
            originDockId: updated.originDockId,
            rejectedAt: params.rejectedAt.toISOString(),
          },
        }),
      });

      return updated;
    });
  }

  async updateDepartureStatus(params: {
    departureId: string;
    fromStatus: DepartureStatus;
    toStatus: DepartureStatus;
    queuePosition: number | null;
    boardingStartedAt?: Date | null;
    boardingClosedAt?: Date | null;
  }): Promise<DepartureRecord> {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.departure.findUnique({
        where: { id: params.departureId },
      });
      if (!current) {
        throw new DomainError("DEPARTURE_NOT_FOUND", "No se encontró la salida indicada.");
      }
      await lockDock(tx, current.originDockId);

      if (current.status !== params.fromStatus) {
        throw new DomainError(
          "CONCURRENT_DEPARTURE_UPDATE",
          "El estado de la salida cambió de forma concurrente.",
        );
      }
      if (params.toStatus === "BOARDING") {
        if (current.arrivalConfirmedAt === null) {
          throw new DomainError(
            "ARRIVAL_NOT_CONFIRMED",
            "Debes confirmar primero que la embarcación llegó al muelle antes de abrir abordaje.",
          );
        }
        const anotherBoarding = await tx.departure.findFirst({
          where: {
            originDockId: current.originDockId,
            vesselKind: current.vesselKind,
            status: "BOARDING",
            id: { not: current.id },
          },
          select: { id: true },
        });
        if (anotherBoarding) {
          throw new DomainError(
            "BOARDING_ALREADY_ACTIVE",
            "Ya hay otra embarcación de este tipo abordando en el muelle.",
          );
        }
      }
      const updated = await tx.departure.update({
        where: { id: params.departureId, version: current.version },
        data: {
          status: params.toStatus,
          queuePosition: params.queuePosition,
          version: { increment: 1 },
          ...(params.toStatus === "BOARDING"
            ? { queueExitRequestedAt: null, queueExitRequestedById: null }
            : {}),
          ...(params.boardingStartedAt !== undefined
            ? { boardingStartedAt: params.boardingStartedAt }
            : {}),
          ...(params.boardingClosedAt !== undefined
            ? { boardingClosedAt: params.boardingClosedAt }
            : {}),
        },
        include: departureInclude,
      });
      return toDepartureRecord(updated);
    });
  }

  async applyQueuePositions(
    dockId: string,
    positions: Array<{ id: string; queuePosition: number }>,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await lockDock(tx, dockId);
      for (const item of positions) {
        await tx.departure.updateMany({
          where: { id: item.id, originDockId: dockId, status: "QUEUED" },
          data: { queuePosition: item.queuePosition, version: { increment: 1 } },
        });
      }
    });
  }

  async listWaitlistByDock(dockId: string): Promise<WaitlistEntryRecord[]> {
    const rows = await this.prisma.waitlistEntry.findMany({
      where: { dockId, status: "WAITING" },
      orderBy: [{ priority: "desc" }, { createdAt: "asc" }],
    });
    return rows.map(toWaitlistRecord);
  }

  async createWaitlistEntry(data: CreateWaitlistEntryData): Promise<WaitlistEntryRecord> {
    const created = await this.prisma.waitlistEntry.create({
      data: {
        dockId: data.dockId,
        passengerId: data.passengerId,
        label: data.label,
        status: "WAITING",
        priority: 0,
        createdById: data.createdById,
      },
    });
    return toWaitlistRecord(created);
  }

  async listBoardingsByDepartureId(departureId: string): Promise<DepartureBoardingItem[]> {
    const rows = await this.prisma.boarding.findMany({
      where: { departureId },
      orderBy: { seatNumber: "asc" },
    });

    const saleIds = Array.from(new Set(rows.map((r) => r.saleId)));
    const passengerIds = Array.from(
      new Set(rows.map((r) => r.passengerId).filter((id): id is string => Boolean(id))),
    );
    const vehicleIds = Array.from(
      new Set(rows.map((r) => r.vehicleId).filter((id): id is string => Boolean(id))),
    );

    const [sales, passengers, vehicles] = await Promise.all([
      saleIds.length > 0
        ? this.prisma.sale.findMany({
            where: { id: { in: saleIds } },
            select: {
              id: true,
              channel: true,
              paymentMethod: true,
              passengerId: true,
              passenger: { select: { fullName: true } },
            },
          })
        : Promise.resolve([]),
      passengerIds.length > 0
        ? this.prisma.user.findMany({
            where: { id: { in: passengerIds } },
            select: { id: true, fullName: true, phone: true },
          })
        : Promise.resolve([]),
      vehicleIds.length > 0
        ? this.prisma.vehicle.findMany({
            where: { id: { in: vehicleIds } },
            select: {
              id: true,
              brand: true,
              model: true,
              plate: true,
              color: true,
              vehicleType: { select: { name: true } },
            },
          })
        : Promise.resolve([]),
    ]);

    const saleMap = new Map(sales.map((s) => [s.id, s]));
    const passengerMap = new Map(passengers.map((p) => [p.id, p]));
    const vehicleMap = new Map(vehicles.map((v) => [v.id, v]));

    return rows.map((row) => {
      const sale = saleMap.get(row.saleId);
      const isTicketOffice = sale?.channel === "TICKET_OFFICE";
      const passenger = row.passengerId ? passengerMap.get(row.passengerId) : null;
      const saleHolderName = sale?.passenger?.fullName?.trim() || null;
      const passengerName = passenger?.fullName.trim()
        ? passenger.fullName.trim()
        : row.passengerId === null && sale?.passengerId && saleHolderName
          ? `Acompañante de ${saleHolderName}`
          : isTicketOffice
            ? "Sin cuenta (boleto)"
            : "Pasajero";
      const vehicle = row.vehicleId ? vehicleMap.get(row.vehicleId) : null;
      const vehicleLabel = vehicle ? `${vehicle.brand} ${vehicle.model}`.trim() : null;

      return {
        id: row.id,
        seatNumber: row.seatNumber,
        passengerName,
        passengerId: row.passengerId,
        passengerPhoneMasked: maskPhone(passenger?.phone),
        isTicketOffice,
        paymentMethod: sale?.paymentMethod === "CASH" ? "CASH" : "BALANCE",
        fareCategory: row.fareCategory,
        amountCharged: Money.fromPesos(row.amountCharged).toDecimalString(),
        ticketCode: row.ticketCode,
        createdAt: row.createdAt.toISOString(),
        status: row.status as DepartureBoardingItem["status"],
        vehicleId: row.vehicleId,
        vehicleLabel,
        vehiclePlate: vehicle?.plate ?? null,
        vehicleTypeName: vehicle?.vehicleType.name ?? null,
        vehicleColor: vehicle?.color ?? null,
      };
    });
  }
}
