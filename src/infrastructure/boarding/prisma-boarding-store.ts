import type {
  BoardingCancellationStore,
  CreatedTicketOfficeSale,
  BoardingPassenger,
  BoardingStore,
  BoardingVehicle,
  CreateBoardingData,
  CreatedBoarding,
  CreateReservedBoardingData,
  CreatedReservedBoarding,
  LockedBoardingCancellation,
  LockedDeparture,
  LockedNextDeparture,
  LockedPassengerSale,
  LockedPassengerSaleBoarding,
  OccupySeatResult,
  PassengerCancellationStore,
  PassengerDepartureBoardings,
  TicketOfficeSaleAudit,
  TicketOfficeStore,
  TicketOfficeTicketData,
} from "@/application/boarding/ports";
import type { ChangeAudit } from "@/application/shared/ports";
import { BoardingError, formatSeatRange, qrRejectMessage } from "@/domain/boarding/boarding";
import { DomainError } from "@/domain/shared/domain-error";
import { pickNextInQueue, reorderQueue } from "@/domain/departures/queue";
import type { FareCategory, VesselKind } from "@/domain/fares/fare";
import type { FareOption } from "@/domain/fares/fare-strategy";
import type { VehicleSpace as VehicleSpaceKind } from "@/domain/fleet/vehicle-space";
import {
  buildBoardingCancelledRefundNotification,
  type NotificationDraft,
  type PersonalNotification,
} from "@/domain/notifications/notification";
import { Money } from "@/domain/shared/money";
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { auditLogData } from "@/infrastructure/audit/prisma-audit-logger";
import { prisma } from "@/infrastructure/db/prisma";
import { createNotificationIfEnabledInTx } from "@/infrastructure/notifications/prisma-notification-repository";
import { PrismaWalletRepository } from "@/infrastructure/wallet/prisma-wallet-repository";

import { recordBoardingCancellation } from "./record-boarding-cancellation";

type Tx = Prisma.TransactionClient;

interface LockedRow {
  id: string;
  status: string;
  passenger_capacity: number;
  occupied_seats: number;
  vessel_kind: VesselKind;
  vessel_name: string;
  destination_dock_name: string;
}

interface LockedNextRow extends LockedRow {
  vessel_code: string;
  arrival_confirmed_at: Date | null;
}

interface LockedCancellationRow {
  boarding_id: string;
  departure_id: string;
  vessel_kind: VesselKind;
  departure_status: string;
  occupied_seats: number;
  passenger_capacity: number;
  boarding_status: string;
  passenger_id: string | null;
  sale_id: string;
  payment_method: "BALANCE" | "CASH";
  cash_shift_id: string | null;
  seat_number: number;
  vehicle_type_id: number | null;
  vehicle_space: VehicleSpaceKind | null;
  amount_charged: string;
  fare_category: FareCategory;
}

interface LockedPassengerSaleRow {
  sale_id: string;
  departure_id: string;
  vessel_kind: VesselKind;
  departure_status: string;
  occupied_seats: number;
  boarding_id: string;
  seat_number: number;
  amount_charged: string;
  fare_category: FareCategory;
  boarding_status: string;
  vehicle_space: VehicleSpaceKind | null;
}

/**
 * Convierte las violaciones de las reglas de la base en errores entendibles. Son la última
 * defensa: el caso de uso ya revisa lo mismo, pero dos escaneos simultáneos del mismo QR en
 * muelles distintos solo los frena el índice único (credencial + paso de tiempo).
 */
export function toBoardingError(error: unknown): unknown {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return error;
  const detail = `${JSON.stringify(error.meta ?? {})} ${error.message}`;
  if (error.code === "P2002") {
    if (detail.includes("boardings_one_active_per_vehicle")) {
      return new BoardingError(
        "VEHICLE_ALREADY_BOARDED",
        "Ese vehículo ya va en este transbordador.",
      );
    }
    if (detail.includes("ticket_code") || detail.includes("ticketCode")) {
      return new DomainError(
        "TICKET_CODE_COLLISION",
        "No se pudo asignar un código único al boleto. Intenta registrar la venta otra vez.",
      );
    }
    if (
      detail.includes("boardings_qr_credential_id_qr_time_step_key") ||
      detail.includes("qr_credential_id") ||
      detail.includes("qrCredentialId")
    ) {
      return new BoardingError("QR_REJECTED", qrRejectMessage("ALREADY_USED"), {
        reason: "ALREADY_USED",
      });
    }
    if (detail.includes("one_active_per_passenger") || detail.includes("passenger_id")) {
      return new BoardingError("ALREADY_BOARDED", "El pasajero ya abordó esta embarcación.");
    }
  }
  if (
    detail.includes("occupied_within_capacity") ||
    detail.includes("dvc_occupied") ||
    detail.includes("departure_vehicle_space_capacity_occupied_check")
  ) {
    return new BoardingError("DEPARTURE_FULL", "La embarcación ya está llena.");
  }
  return error;
}

export class PrismaBoardingStore
  implements
    BoardingStore<Tx>,
    TicketOfficeStore<Tx>,
    BoardingCancellationStore<Tx>,
    PassengerCancellationStore<Tx>
{
  private readonly wallets: PrismaWalletRepository;

  constructor(private readonly db: PrismaClient = prisma) {
    this.wallets = new PrismaWalletRepository(db);
  }

  async run<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    try {
      return await this.db.$transaction(work, {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
        maxWait: 10_000,
        timeout: 10_000,
      });
    } catch (error) {
      throw toBoardingError(error);
    }
  }

  private async listActiveSeatNumbers(tx: Tx, departureId: string): Promise<number[]> {
    const rows = await tx.boarding.findMany({
      where: { departureId, status: "BOARDED" },
      select: { seatNumber: true },
      orderBy: { seatNumber: "asc" },
    });
    return rows.map((row) => row.seatNumber);
  }

  async lockBoardingDeparture(
    tx: Tx,
    dockId: string,
    vesselKind?: VesselKind,
  ): Promise<LockedDeparture | null> {
    // Primero el muelle y luego la salida: el mismo orden que usa la fila (#43) al formar o
    // cerrar abordaje, para que escanear y mover la fila a la vez nunca se bloqueen entre sí.
    // Dos escaneos del mismo muelle quedan en fila y el segundo ve el cupo que dejó el primero.
    await tx.$executeRaw`SELECT id FROM docks WHERE id = ${dockId}::uuid FOR UPDATE`;
    const rows = vesselKind
      ? await tx.$queryRaw<LockedRow[]>`
          SELECT d.id, d.status::text AS status, d.passenger_capacity, d.occupied_seats,
                 d.vessel_kind::text AS vessel_kind, v.name AS vessel_name, dd.name AS destination_dock_name
          FROM departures d
          JOIN vessels v ON v.id = d.vessel_id
          JOIN docks dd ON dd.id = d.destination_dock_id
          WHERE d.origin_dock_id = ${dockId}::uuid
            AND d.vessel_kind = ${vesselKind}::vessel_kind
            AND d.status = 'BOARDING'
          FOR UPDATE OF d`
      : await tx.$queryRaw<LockedRow[]>`
          SELECT d.id, d.status::text AS status, d.passenger_capacity, d.occupied_seats,
                 d.vessel_kind::text AS vessel_kind, v.name AS vessel_name, dd.name AS destination_dock_name
          FROM departures d
          JOIN vessels v ON v.id = d.vessel_id
          JOIN docks dd ON dd.id = d.destination_dock_id
          WHERE d.origin_dock_id = ${dockId}::uuid AND d.status = 'BOARDING'
          ORDER BY d.boarding_started_at ASC NULLS LAST
          LIMIT 1
          FOR UPDATE OF d`;
    const row = rows[0];
    if (!row) return null;

    const activeSeats = await this.listActiveSeatNumbers(tx, row.id);

    return {
      id: row.id,
      status: row.status,
      vesselKind: row.vessel_kind,
      vesselName: row.vessel_name,
      destinationDockName: row.destination_dock_name,
      passengerCapacity: Number(row.passenger_capacity),
      occupiedSeats: Number(row.occupied_seats),
      activeSeats,
    };
  }

  async findBoardingDeparture(
    tx: Tx,
    dockId: string,
    vesselKind?: VesselKind,
  ): Promise<LockedDeparture | null> {
    const departure = await tx.departure.findFirst({
      where: {
        originDockId: dockId,
        status: "BOARDING",
        ...(vesselKind ? { vesselKind } : {}),
      },
      orderBy: { boardingStartedAt: "asc" },
      select: {
        id: true,
        status: true,
        vesselKind: true,
        passengerCapacity: true,
        occupiedSeats: true,
        vessel: { select: { name: true } },
        destinationDock: { select: { name: true } },
      },
    });
    if (!departure) return null;

    const activeSeats = await this.listActiveSeatNumbers(tx, departure.id);

    return {
      id: departure.id,
      status: departure.status,
      vesselKind: departure.vesselKind,
      vesselName: departure.vessel.name,
      destinationDockName: departure.destinationDock.name,
      passengerCapacity: departure.passengerCapacity,
      occupiedSeats: departure.occupiedSeats,
      activeSeats,
    };
  }

  async findNextConfirmedBoatDeparture(
    tx: Tx,
    dockId: string,
  ): Promise<LockedNextDeparture | null> {
    const departure = await tx.departure.findFirst({
      where: {
        originDockId: dockId,
        vesselKind: "BOAT",
        status: "QUEUED",
        arrivalConfirmedAt: { not: null },
      },
      orderBy: [{ queuePosition: "asc" }, { createdAt: "asc" }],
      select: {
        id: true,
        status: true,
        vesselKind: true,
        passengerCapacity: true,
        occupiedSeats: true,
        arrivalConfirmedAt: true,
        vessel: { select: { name: true, code: true } },
        destinationDock: { select: { name: true } },
      },
    });
    if (!departure) return null;

    const activeSeats = await this.listActiveSeatNumbers(tx, departure.id);

    return {
      id: departure.id,
      status: departure.status,
      vesselKind: departure.vesselKind,
      vesselName: departure.vessel.name,
      vesselCode: departure.vessel.code,
      destinationDockName: departure.destinationDock.name,
      passengerCapacity: departure.passengerCapacity,
      occupiedSeats: departure.occupiedSeats,
      arrivalConfirmedAt: departure.arrivalConfirmedAt,
      activeSeats,
    };
  }

  async lockNextConfirmedBoatDeparture(
    tx: Tx,
    dockId: string,
  ): Promise<LockedNextDeparture | null> {
    // Se invoca DESPUÉS de `lockBoardingDeparture` (muelle → salida abordando → salida en fila)
    // para mantener un orden determinista de bloqueos sin interbloqueos.
    const rows = await tx.$queryRaw<LockedNextRow[]>`
      SELECT d.id, d.status::text AS status, d.passenger_capacity, d.occupied_seats,
             d.vessel_kind::text AS vessel_kind, v.name AS vessel_name, v.code AS vessel_code,
             dd.name AS destination_dock_name, d.arrival_confirmed_at
      FROM departures d
      JOIN vessels v ON v.id = d.vessel_id
      JOIN docks dd ON dd.id = d.destination_dock_id
      WHERE d.origin_dock_id = ${dockId}::uuid
        AND d.vessel_kind = 'BOAT'::vessel_kind
        AND d.status = 'QUEUED'
        AND d.arrival_confirmed_at IS NOT NULL
      ORDER BY d.queue_position ASC NULLS LAST, d.created_at ASC
      LIMIT 1
      FOR UPDATE OF d`;
    const row = rows[0];
    if (!row) return null;

    const activeSeats = await this.listActiveSeatNumbers(tx, row.id);

    return {
      id: row.id,
      status: row.status,
      vesselKind: row.vessel_kind,
      vesselName: row.vessel_name,
      vesselCode: row.vessel_code,
      destinationDockName: row.destination_dock_name,
      passengerCapacity: Number(row.passenger_capacity),
      occupiedSeats: Number(row.occupied_seats),
      arrivalConfirmedAt: row.arrival_confirmed_at,
      activeSeats,
    };
  }

  async getMaxTicketsPerSale(tx: Tx): Promise<number> {
    const setting = await tx.systemSetting.findUnique({
      where: { key: "max_tickets_per_sale" },
      select: { value: true },
    });
    if (typeof setting?.value !== "number" || !Number.isSafeInteger(setting.value)) {
      throw new DomainError(
        "INVALID_TICKET_SALE_LIMIT",
        "No se encontró una configuración válida del máximo de boletos por venta.",
      );
    }
    return setting.value;
  }

  ensureOpenCashShift(
    tx: Tx,
    input: { adminId: string; deviceId: string; at: Date },
  ): Promise<string> {
    return this.wallets.ensureOpenCashShift(tx, input);
  }

  async createTicketOfficeSale(
    tx: Tx,
    input: {
      departureId: string;
      registeredById: string;
      deviceId: string;
      cashShiftId: string;
      tickets: TicketOfficeTicketData[];
      total: Money;
      at: Date;
    },
    audit: TicketOfficeSaleAudit,
  ): Promise<CreatedTicketOfficeSale> {
    const sale = await tx.sale.create({
      data: {
        channel: "TICKET_OFFICE",
        registeredById: input.registeredById,
        deviceId: input.deviceId,
        cashShiftId: input.cashShiftId,
        paymentMethod: "CASH",
        ticketCount: input.tickets.length,
        totalAmount: input.total.toDecimalString(),
        createdAt: input.at,
      },
      select: { id: true },
    });

    const tickets: CreatedTicketOfficeSale["tickets"] = [];
    for (const ticket of input.tickets) {
      const boarding = await tx.boarding.create({
        data: {
          departureId: input.departureId,
          saleId: sale.id,
          seatNumber: ticket.seatNumber,
          fareId: ticket.fareId,
          fareCategory: ticket.category,
          amountCharged: ticket.amount.toDecimalString(),
          ticketCode: ticket.ticketCode,
          createdAt: input.at,
        },
        select: { id: true },
      });
      tickets.push({
        boardingId: boarding.id,
        seatNumber: ticket.seatNumber,
        ticketCode: ticket.ticketCode,
        amount: ticket.amount,
      });
    }

    await tx.auditLog.create({
      data: auditLogData({
        userId: audit.userId,
        deviceId: audit.deviceId,
        action: audit.action,
        entity: "sales",
        entityId: sale.id,
        details: audit.details,
      }),
    });

    return { saleId: sale.id, tickets };
  }

  async lockBoardingForCancellation(
    tx: Tx,
    dockId: string,
    boardingId: string,
  ): Promise<LockedBoardingCancellation | null> {
    await tx.$executeRaw`SELECT id FROM docks WHERE id = ${dockId}::uuid FOR UPDATE`;
    const rows = await tx.$queryRaw<LockedCancellationRow[]>`
      SELECT b.id AS boarding_id, d.id AS departure_id, d.vessel_kind::text AS vessel_kind,
             d.status::text AS departure_status,
             d.occupied_seats, d.passenger_capacity, b.status::text AS boarding_status,
             COALESCE(b.passenger_id, s.passenger_id) AS passenger_id,
             s.id AS sale_id, s.payment_method::text AS payment_method,
             s.cash_shift_id, b.seat_number, f.vehicle_type_id,
             vt.space::text AS vehicle_space,
             b.amount_charged::text AS amount_charged, b.fare_category::text AS fare_category
      FROM boardings b
      JOIN departures d ON d.id = b.departure_id
      JOIN sales s ON s.id = b.sale_id
      JOIN fares f ON f.id = b.fare_id
      LEFT JOIN vehicle_types vt ON vt.id = f.vehicle_type_id
      WHERE b.id = ${boardingId}::uuid AND d.origin_dock_id = ${dockId}::uuid
      FOR UPDATE OF d, b, s`;
    const row = rows[0];
    if (!row) return null;

    return {
      boardingId: row.boarding_id,
      departureId: row.departure_id,
      vesselKind: row.vessel_kind,
      departureStatus: row.departure_status,
      occupiedSeats: Number(row.occupied_seats),
      passengerCapacity: Number(row.passenger_capacity),
      boardingStatus: row.boarding_status,
      passengerId: row.passenger_id,
      saleId: row.sale_id,
      paymentMethod: row.payment_method,
      cashShiftId: row.cash_shift_id,
      seatNumber: Number(row.seat_number),
      vehicleTypeId: row.vehicle_type_id,
      vehicleSpace: row.vehicle_space,
      amount: Money.fromPesos(row.amount_charged),
      fareCategory: row.fare_category,
    };
  }

  async cancelBoarding(
    tx: Tx,
    input: {
      boarding: LockedBoardingCancellation;
      adminId: string;
      deviceId: string;
      reason: string;
      refund: boolean;
      at: Date;
      notificationDraft?: NotificationDraft | null;
    },
  ): Promise<{ notifications: PersonalNotification[] }> {
    const { boarding } = input;
    const notifications: PersonalNotification[] = [];

    const refundMethod = !input.refund
      ? ("NONE" as const)
      : boarding.paymentMethod === "CASH"
        ? ("CASH" as const)
        : ("BALANCE" as const);
    const refundedAmount = input.refund ? boarding.amount : Money.zero();
    let refundCashShiftId: string | null = null;

    if (refundMethod === "CASH") {
      refundCashShiftId = await this.wallets.ensureOpenCashShift(tx, {
        adminId: input.adminId,
        deviceId: input.deviceId,
        at: input.at,
      });
    }

    await recordBoardingCancellation(tx, {
      boardingId: boarding.boardingId,
      cancelReason: input.reason,
      cancelledAt: input.at,
      cancelledById: input.adminId,
      refundMethod,
      refundedAmount,
      refundCashShiftId,
    });

    const freedSeat = await tx.departure.updateMany({
      where: { id: boarding.departureId, occupiedSeats: { gt: 0 } },
      data: { occupiedSeats: { decrement: 1 }, version: { increment: 1 } },
    });
    if (freedSeat.count !== 1) {
      throw new DomainError(
        "DEPARTURE_OCCUPANCY_INCONSISTENT",
        "No se pudo liberar el lugar porque la ocupación de la salida no coincide.",
      );
    }

    if (boarding.vehicleSpace !== null) {
      const freedVehicleSpace = await tx.departureVehicleSpaceCapacity.updateMany({
        where: {
          departureId: boarding.departureId,
          space: boarding.vehicleSpace,
          occupied: { gt: 0 },
        },
        data: { occupied: { decrement: 1 } },
      });
      if (freedVehicleSpace.count !== 1) {
        throw new DomainError(
          "VEHICLE_OCCUPANCY_INCONSISTENT",
          "No se pudo liberar el espacio del vehículo.",
        );
      }
    }

    if (refundMethod === "BALANCE") {
      if (!boarding.passengerId) {
        throw new DomainError(
          "REFUND_WALLET_MISSING",
          "No se encontró el monedero para reembolsar este abordaje.",
        );
      }
      await this.wallets.credit(
        tx,
        {
          userId: boarding.passengerId,
          amount: boarding.amount,
          type: "REFUND",
          performedById: input.adminId,
          at: input.at,
          reason: input.reason,
          saleId: boarding.saleId,
        },
        {
          userId: input.adminId,
          action: "WALLET_BOARDING_REFUND",
          details: {
            boardingId: boarding.boardingId,
            departureId: boarding.departureId,
            amountCents: boarding.amount.cents,
            reason: input.reason,
          },
        },
      );
      const draft =
        input.notificationDraft ??
        buildBoardingCancelledRefundNotification({
          refundAmountCents: boarding.amount.cents,
          reason: input.reason,
        });
      const createdNotification = await createNotificationIfEnabledInTx(tx, {
        userId: boarding.passengerId,
        draft,
        createdAt: input.at,
      });
      if (createdNotification) {
        notifications.push(createdNotification);
      }
    } else if (refundMethod === "CASH") {
      await tx.auditLog.create({
        data: auditLogData({
          userId: input.adminId,
          deviceId: input.deviceId,
          action: "TICKET_OFFICE_CASH_REFUND",
          entity: "cash_shifts",
          entityId: refundCashShiftId,
          details: {
            boardingId: boarding.boardingId,
            saleId: boarding.saleId,
            amountCents: boarding.amount.cents,
            seatNumber: boarding.seatNumber,
            reason: input.reason,
          },
        }),
      });
    } else if (boarding.passengerId && input.notificationDraft) {
      const createdNotification = await createNotificationIfEnabledInTx(tx, {
        userId: boarding.passengerId,
        draft: input.notificationDraft,
        createdAt: input.at,
      });
      if (createdNotification) {
        notifications.push(createdNotification);
      }
    }

    await tx.auditLog.create({
      data: auditLogData({
        userId: input.adminId,
        deviceId: input.deviceId,
        action: "BOARDING_CANCELLED",
        entity: "boardings",
        entityId: boarding.boardingId,
        details: {
          departureId: boarding.departureId,
          saleId: boarding.saleId,
          seatNumber: boarding.seatNumber,
          fareCategory: boarding.fareCategory,
          paymentMethod: boarding.paymentMethod,
          amountCents: boarding.amount.cents,
          refundMethod,
          refundedAmountCents: refundedAmount.cents,
          refundCashShiftId,
          reason: input.reason,
        },
      }),
    });

    return { notifications };
  }

  async lockSaleForPassengerCancellation(
    tx: Tx,
    saleId: string,
    passengerId: string,
  ): Promise<LockedPassengerSale | null> {
    const origin = await tx.$queryRaw<Array<{ departure_id: string }>>`
      SELECT b.departure_id
      FROM boardings b
      JOIN sales s ON s.id = b.sale_id
      WHERE s.id = ${saleId}::uuid
        AND s.passenger_id = ${passengerId}::uuid
        AND s.channel = 'QR_BALANCE'
      LIMIT 1`;
    const targetDepartureId = origin[0]?.departure_id;
    if (!targetDepartureId) return null;

    // Bloquea la salida y TODAS las ventas QR y abordajes de ese pasajero en la misma salida.
    const rows = await tx.$queryRaw<LockedPassengerSaleRow[]>`
      SELECT s.id AS sale_id,
             d.id AS departure_id,
             d.vessel_kind::text AS vessel_kind,
             d.status::text AS departure_status,
             d.occupied_seats,
             b.id AS boarding_id,
             b.seat_number,
             b.amount_charged::text AS amount_charged,
             b.fare_category::text AS fare_category,
             b.status::text AS boarding_status,
             vt.space::text AS vehicle_space
      FROM boardings b
      JOIN departures d ON d.id = b.departure_id
      JOIN sales s ON s.id = b.sale_id
      JOIN fares f ON f.id = b.fare_id
      LEFT JOIN vehicle_types vt ON vt.id = f.vehicle_type_id
      WHERE d.id = ${targetDepartureId}::uuid
        AND s.passenger_id = ${passengerId}::uuid
        AND s.channel = 'QR_BALANCE'
      ORDER BY s.created_at ASC, b.seat_number ASC
      FOR UPDATE OF d, b, s`;
    const first = rows[0];
    if (!first) return null;

    return {
      saleId,
      departureId: first.departure_id,
      vesselKind: first.vessel_kind,
      departureStatus: first.departure_status,
      occupiedSeats: Number(first.occupied_seats),
      boardings: rows.map((row) => ({
        id: row.boarding_id,
        saleId: row.sale_id,
        seatNumber: Number(row.seat_number),
        amountCents: Money.fromPesos(row.amount_charged).cents,
        fareCategory: row.fare_category,
        status: row.boarding_status,
        vehicleSpace: row.vehicle_space,
      })),
    };
  }

  async cancelPassengerTickets(
    tx: Tx,
    input: {
      saleId: string;
      departureId: string;
      passengerId: string;
      tickets: LockedPassengerSaleBoarding[];
      refund: boolean;
      cancelReason: string;
      at: Date;
      notificationDraft: NotificationDraft;
    },
  ): Promise<{ notifications: PersonalNotification[] }> {
    const count = input.tickets.length;
    const notifications: PersonalNotification[] = [];

    for (const ticket of input.tickets) {
      await recordBoardingCancellation(tx, {
        boardingId: ticket.id,
        cancelReason: input.cancelReason,
        cancelledAt: input.at,
        cancelledById: input.passengerId,
        refundMethod: input.refund ? "BALANCE" : "NONE",
        refundedAmount: input.refund ? Money.fromCents(ticket.amountCents) : Money.zero(),
        refundCashShiftId: null,
      });
    }

    const freedSeats = await tx.departure.updateMany({
      where: { id: input.departureId, occupiedSeats: { gte: count } },
      data: { occupiedSeats: { decrement: count }, version: { increment: 1 } },
    });
    if (freedSeats.count !== 1) {
      throw new DomainError(
        "DEPARTURE_OCCUPANCY_INCONSISTENT",
        "No se pudieron liberar los lugares porque la ocupación de la salida no coincide.",
      );
    }

    for (const ticket of input.tickets) {
      if (ticket.vehicleSpace) {
        const freedVehicleSpace = await tx.departureVehicleSpaceCapacity.updateMany({
          where: {
            departureId: input.departureId,
            space: ticket.vehicleSpace,
            occupied: { gt: 0 },
          },
          data: { occupied: { decrement: 1 } },
        });
        if (freedVehicleSpace.count !== 1) {
          throw new DomainError(
            "VEHICLE_OCCUPANCY_INCONSISTENT",
            "No se pudo liberar el espacio del vehículo.",
          );
        }
      }
    }

    if (input.refund) {
      const bySale = new Map<string, { amountCents: number; seats: number[]; count: number }>();
      for (const ticket of input.tickets) {
        const ticketSaleId = ticket.saleId ?? input.saleId;
        const group = bySale.get(ticketSaleId);
        if (group) {
          group.amountCents += ticket.amountCents;
          group.seats.push(ticket.seatNumber);
          group.count += 1;
        } else {
          bySale.set(ticketSaleId, {
            amountCents: ticket.amountCents,
            seats: [ticket.seatNumber],
            count: 1,
          });
        }
      }
      for (const [groupSaleId, group] of bySale) {
        if (group.amountCents <= 0) continue;
        const groupSeats = [...group.seats].sort((a, b) => a - b);
        await this.wallets.credit(
          tx,
          {
            userId: input.passengerId,
            amount: Money.fromCents(group.amountCents),
            type: "REFUND",
            performedById: input.passengerId,
            at: input.at,
            reason: input.cancelReason,
            saleId: groupSaleId,
          },
          {
            userId: input.passengerId,
            action: "WALLET_BOARDING_REFUND",
            details: {
              saleId: groupSaleId,
              departureId: input.departureId,
              ticketCount: group.count,
              seats: groupSeats,
              amountCents: group.amountCents,
              reason: input.cancelReason,
            },
          },
        );
      }
    }

    const createdNotification = await createNotificationIfEnabledInTx(tx, {
      userId: input.passengerId,
      draft: input.notificationDraft,
      createdAt: input.at,
    });
    if (createdNotification) {
      notifications.push(createdNotification);
    }

    for (const ticket of input.tickets) {
      await tx.auditLog.create({
        data: auditLogData({
          userId: input.passengerId,
          action: "BOARDING_CANCELLED_BY_PASSENGER",
          entity: "boardings",
          entityId: ticket.id,
          details: {
            departureId: input.departureId,
            saleId: ticket.saleId ?? input.saleId,
            seatNumber: ticket.seatNumber,
            amountCents: ticket.amountCents,
            refunded: input.refund,
          },
        }),
      });
    }

    return { notifications };
  }

  async findPassenger(tx: Tx, userId: string): Promise<BoardingPassenger | null> {
    const user = await tx.user.findFirst({
      where: { id: userId, role: "PASSENGER" },
      select: {
        id: true,
        fullName: true,
        status: true,
        deletedAt: true,
        discountRequests: {
          where: { status: "APPROVED" },
          orderBy: [{ reviewedAt: "desc" }, { createdAt: "desc" }],
          take: 1,
          select: { discountType: true, status: true, validUntil: true },
        },
      },
    });
    if (!user) return null;
    const discount = user.discountRequests[0];
    return {
      id: user.id,
      fullName: user.fullName,
      active: user.status === "ACTIVE" && user.deletedAt === null,
      discount: discount
        ? { type: discount.discountType, status: discount.status, validUntil: discount.validUntil }
        : null,
    };
  }

  async hasActiveBoarding(tx: Tx, departureId: string, passengerId: string): Promise<boolean> {
    const count = await tx.boarding.count({
      where: { departureId, passengerId, status: "BOARDED" },
    });
    return count > 0;
  }

  async getPassengerDepartureBoardings(
    tx: Tx,
    departureId: string,
    passengerId: string,
    options?: { lock?: boolean },
  ): Promise<PassengerDepartureBoardings> {
    if (options?.lock) {
      // Bloquea la fila del pasajero para serializar dos escaneos simultáneos y no pasar del límite.
      await tx.$executeRaw`SELECT id FROM users WHERE id = ${passengerId}::uuid FOR UPDATE`;
    }
    const rows = await tx.boarding.findMany({
      where: {
        departureId,
        status: "BOARDED",
        OR: [{ passengerId }, { sale: { passengerId } }],
      },
      orderBy: { seatNumber: "asc" },
      select: { seatNumber: true, passengerId: true },
    });
    return {
      seats: rows.map((row) => row.seatNumber),
      activeTickets: rows.length,
      hasOwnSeat: rows.some((row) => row.passengerId === passengerId),
    };
  }

  async hasUsedQrCode(tx: Tx, qrCredentialId: string, qrTimeStep: number): Promise<boolean> {
    const count = await tx.boarding.count({
      where: { qrCredentialId, qrTimeStep: BigInt(qrTimeStep) },
    });
    return count > 0;
  }

  async hasActiveDiscountedBoarding(
    tx: Tx,
    passengerId: string,
    options?: { lock?: boolean },
  ): Promise<boolean> {
    if (options?.lock !== false) {
      // Bloquea la fila del pasajero dentro de la transacción para serializar dos escaneos
      // simultáneos (incluso en muelles distintos) y evitar que ambos obtengan descuento.
      await tx.$executeRaw`SELECT id FROM users WHERE id = ${passengerId}::uuid FOR UPDATE`;
    }
    const count = await tx.boarding.count({
      where: {
        passengerId,
        status: { not: "CANCELLED" },
        fareCategory: { in: ["STUDENT", "INAPAM"] },
        departure: { status: { notIn: ["FINISHED", "CANCELLED"] } },
      },
    });
    return count > 0;
  }

  async listPassengerVehicles(tx: Tx, ownerId: string): Promise<BoardingVehicle[]> {
    const vehicles = await tx.vehicle.findMany({
      where: { ownerId, deletedAt: null },
      orderBy: { plate: "asc" },
      select: {
        id: true,
        plate: true,
        brand: true,
        model: true,
        color: true,
        vehicleType: { select: { id: true, name: true, space: true } },
      },
    });
    return vehicles.map((v) => ({
      id: v.id,
      vehicleTypeId: v.vehicleType.id,
      vehicleTypeName: v.vehicleType.name,
      vehicleSpace: v.vehicleType.space,
      plate: v.plate,
      color: v.color,
      description: `${v.brand} ${v.model} ${v.color}`,
    }));
  }

  async listBoardedVehicleIds(tx: Tx, departureId: string): Promise<string[]> {
    const rows = await tx.boarding.findMany({
      where: { departureId, status: "BOARDED", vehicleId: { not: null } },
      select: { vehicleId: true },
    });
    return rows.map((row) => row.vehicleId).filter((id): id is string => id !== null);
  }

  async getVehicleSpace(tx: Tx, departureId: string, space: VehicleSpaceKind) {
    return tx.departureVehicleSpaceCapacity.findUnique({
      where: { departureId_space: { departureId, space } },
      select: { capacity: true, occupied: true },
    });
  }

  async listFares(tx: Tx, vesselKind: VesselKind, at: Date): Promise<FareOption[]> {
    const rows = await tx.fare.findMany({
      where: {
        vesselKind,
        validFrom: { lte: at },
        OR: [{ validTo: null }, { validTo: { gt: at } }],
      },
      include: { vehicleType: { select: { space: true, name: true } } },
    });
    return rows.map((row) => ({
      id: row.id,
      vesselKind: row.vesselKind,
      category: row.category,
      vehicleTypeId: row.vehicleTypeId,
      vehicleSpace: row.vehicleType?.space ?? null,
      vehicleTypeName: row.vehicleType?.name ?? null,
      amount: Money.fromPesos(row.amount),
      validFrom: row.validFrom,
      validTo: row.validTo,
    }));
  }

  async getBalance(tx: Tx, userId: string): Promise<Money | null> {
    const wallet = await tx.wallet.findUnique({ where: { userId }, select: { balance: true } });
    return wallet ? Money.fromPesos(wallet.balance) : null;
  }

  async createBoarding(
    tx: Tx,
    data: CreateBoardingData,
    audit: ChangeAudit,
  ): Promise<CreatedBoarding> {
    const companions = data.companions ?? [];
    const ticketCount = 1 + companions.length;
    const totalAmount = data.totalAmount ?? data.amount;
    const seatNumbers = [data.seatNumber, ...companions.map((c) => c.seatNumber)];
    const debitReason =
      ticketCount === 1
        ? `Cruce · lugar ${data.seatNumber}`
        : `Cruce · ${ticketCount} boletos · lugares ${formatSeatRange(seatNumbers)}`;

    const sale = await tx.sale.create({
      data: {
        channel: "QR_BALANCE",
        passengerId: data.passengerId,
        registeredById: data.registeredById,
        deviceId: data.deviceId,
        paymentMethod: "BALANCE",
        ticketCount,
        totalAmount: totalAmount.toDecimalString(),
        createdAt: data.at,
      },
      select: { id: true },
    });

    // El cobro reutiliza el monedero (bloqueo optimista + movimiento FARE_CHARGE + bitácora).
    const charge = await this.wallets.debit(
      tx,
      {
        userId: data.passengerId,
        amount: totalAmount,
        type: "FARE_CHARGE",
        performedById: data.registeredById,
        at: data.at,
        reason: debitReason,
        saleId: sale.id,
      },
      { userId: audit.userId, action: "WALLET_FARE_CHARGE", details: { saleId: sale.id } },
    );

    const boarding = await tx.boarding.create({
      data: {
        departureId: data.departureId,
        saleId: sale.id,
        passengerId: data.firstTicketAsCompanion ? null : data.passengerId,
        vehicleId: data.vehicleId,
        seatNumber: data.seatNumber,
        fareId: data.fareId,
        fareCategory: data.fareCategory,
        amountCharged: data.amount.toDecimalString(),
        qrCredentialId: data.qrCredentialId,
        qrTimeStep: BigInt(data.qrTimeStep),
        ticketCode: data.firstTicketAsCompanion ? (data.firstTicketCode ?? null) : null,
        createdAt: data.at,
      },
      select: { id: true },
    });

    const companionBoardings: NonNullable<CreatedBoarding["companionBoardings"]> = [];
    for (const companion of companions) {
      const createdCompanion = await tx.boarding.create({
        data: {
          departureId: data.departureId,
          saleId: sale.id,
          passengerId: null,
          vehicleId: null,
          seatNumber: companion.seatNumber,
          fareId: companion.fareId,
          fareCategory: companion.fareCategory,
          amountCharged: companion.amount.toDecimalString(),
          qrCredentialId: null,
          qrTimeStep: null,
          ticketCode: companion.ticketCode,
          createdAt: data.at,
        },
        select: { id: true },
      });
      companionBoardings.push({
        boardingId: createdCompanion.id,
        seatNumber: companion.seatNumber,
        ticketCode: companion.ticketCode,
        amount: companion.amount,
      });
    }

    await tx.auditLog.create({
      data: auditLogData({
        ...audit,
        deviceId: data.deviceId,
        entity: "boardings",
        entityId: boarding.id,
      }),
    });

    return {
      saleId: sale.id,
      boardingId: boarding.id,
      balanceAfter: Money.fromCents(charge.balanceAfterCents),
      companionBoardings,
    };
  }

  async createReservedBoarding(
    tx: Tx,
    data: CreateReservedBoardingData,
    audit: ChangeAudit,
  ): Promise<CreatedReservedBoarding> {
    const ticketCount = data.tickets.length;
    const seatNumbers = data.tickets.map((t) => t.seatNumber);
    const debitReason =
      ticketCount === 1
        ? `Apartado en ${data.vesselName} · lugar ${seatNumbers[0]}`
        : `Apartado en ${data.vesselName} · ${ticketCount} boletos · lugares ${formatSeatRange(seatNumbers)}`;

    const sale = await tx.sale.create({
      data: {
        channel: "QR_BALANCE",
        passengerId: data.passengerId,
        registeredById: data.registeredById,
        deviceId: data.deviceId,
        paymentMethod: "BALANCE",
        ticketCount,
        totalAmount: data.totalAmount.toDecimalString(),
        createdAt: data.at,
      },
      select: { id: true },
    });

    const charge = await this.wallets.debit(
      tx,
      {
        userId: data.passengerId,
        amount: data.totalAmount,
        type: "FARE_CHARGE",
        performedById: data.registeredById,
        at: data.at,
        reason: debitReason,
        saleId: sale.id,
      },
      { userId: audit.userId, action: "WALLET_FARE_CHARGE", details: { saleId: sale.id } },
    );

    const createdTickets: CreatedReservedBoarding["tickets"] = [];
    for (const ticket of data.tickets) {
      const created = await tx.boarding.create({
        data: {
          departureId: data.departureId,
          saleId: sale.id,
          passengerId: null,
          vehicleId: null,
          seatNumber: ticket.seatNumber,
          fareId: ticket.fareId,
          fareCategory: ticket.fareCategory,
          amountCharged: ticket.amount.toDecimalString(),
          qrCredentialId: null,
          qrTimeStep: null,
          ticketCode: ticket.ticketCode,
          createdAt: data.at,
        },
        select: { id: true },
      });
      createdTickets.push({
        boardingId: created.id,
        seatNumber: ticket.seatNumber,
        ticketCode: ticket.ticketCode,
        amount: ticket.amount,
      });
    }

    await tx.auditLog.create({
      data: auditLogData({
        ...audit,
        deviceId: data.deviceId,
        entity: "sales",
        entityId: sale.id,
        details: {
          ...audit.details,
          saleId: sale.id,
          originSaleId: data.originSaleId,
        },
      }),
    });

    return {
      saleId: sale.id,
      balanceAfter: Money.fromCents(charge.balanceAfterCents),
      tickets: createdTickets,
    };
  }

  async occupyReservedSeats(
    tx: Tx,
    input: {
      departureId: string;
      seats: number;
      passengerCapacity: number;
    },
  ): Promise<void> {
    const updated = await tx.departure.updateMany({
      where: {
        id: input.departureId,
        status: "QUEUED",
        arrivalConfirmedAt: { not: null },
        occupiedSeats: { lte: input.passengerCapacity - input.seats },
      },
      data: {
        occupiedSeats: { increment: input.seats },
        version: { increment: 1 },
      },
    });
    if (updated.count !== 1) {
      throw new BoardingError(
        "NOT_ENOUGH_SEATS",
        "No se pudieron apartar los lugares en la siguiente lancha porque el cupo cambió.",
      );
    }
  }

  async occupySeat(
    tx: Tx,
    input: {
      departureId: string;
      vehicleSpace: VehicleSpaceKind | null;
      seats?: number;
      closeWhenFull: boolean;
      at: Date;
    },
  ): Promise<OccupySeatResult> {
    const seats = input.seats ?? 1;
    const departure = await tx.departure.update({
      where: { id: input.departureId },
      data: {
        occupiedSeats: { increment: seats },
        version: { increment: 1 },
        ...(input.closeWhenFull ? { status: "BOARDING_CLOSED", boardingClosedAt: input.at } : {}),
      },
      select: { originDockId: true, vesselKind: true },
    });

    if (input.vehicleSpace !== null) {
      await tx.departureVehicleSpaceCapacity.update({
        where: {
          departureId_space: {
            departureId: input.departureId,
            space: input.vehicleSpace,
          },
        },
        data: { occupied: { increment: 1 } },
      });
    }

    if (!input.closeWhenFull) return { departureClosed: false, nextDepartureId: null };

    // Se llenó: pasa a abordar la siguiente confirmada de la fila del mismo muelle y tipo,
    // con las MISMAS reglas de la fila: la de menor posición, y las demás se renumeran 1, 2, 3…
    const queued = await tx.departure.findMany({
      where: {
        originDockId: departure.originDockId,
        vesselKind: departure.vesselKind,
        status: "QUEUED",
      },
      orderBy: [{ queuePosition: "asc" }, { createdAt: "asc" }],
      select: { id: true, queuePosition: true, vesselKind: true, arrivalConfirmedAt: true },
    });
    const next = pickNextInQueue(queued, departure.vesselKind);
    if (!next) return { departureClosed: true, nextDepartureId: null };

    await tx.departure.update({
      where: { id: next.id },
      data: {
        status: "BOARDING",
        boardingStartedAt: input.at,
        queuePosition: null,
        version: { increment: 1 },
      },
    });
    for (const item of reorderQueue(queued.filter((d) => d.id !== next.id))) {
      await tx.departure.update({
        where: { id: item.id },
        data: { queuePosition: item.queuePosition, version: { increment: 1 } },
      });
    }
    return { departureClosed: true, nextDepartureId: next.id };
  }
}
