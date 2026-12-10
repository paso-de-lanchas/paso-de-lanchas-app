import type { TicketOfficeQueries } from "@/application/boarding/ticket-office-queries";
import { DomainError } from "@/domain/shared/domain-error";
import { Money } from "@/domain/shared/money";
import type { PrismaClient } from "@/generated/prisma/client";
import { prisma } from "@/infrastructure/db/prisma";

export function createPrismaTicketOfficeQueries(db: PrismaClient = prisma): TicketOfficeQueries {
  return {
    async findTicketOfficeDeparture(dockId, at, vesselKind) {
      const departure = await db.departure.findFirst({
        where: {
          originDockId: dockId,
          status: "BOARDING",
          ...(vesselKind ? { vesselKind } : {}),
        },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          passengerCapacity: true,
          occupiedSeats: true,
          vessel: { select: { name: true, kind: true } },
          destinationDock: { select: { name: true } },
        },
      });
      if (!departure) return null;

      const [fares, setting] = await Promise.all([
        db.fare.findMany({
          where: {
            vesselKind: departure.vessel.kind,
            ...(departure.vessel.kind === "BOAT" ? { category: { not: "VEHICLE" } } : {}),
            validFrom: { lte: at },
            OR: [{ validTo: null }, { validTo: { gt: at } }],
          },
          include: { vehicleType: { select: { name: true } } },
          orderBy: [{ category: "asc" }, { vehicleTypeId: "asc" }],
        }),
        db.systemSetting.findUnique({
          where: { key: "max_tickets_per_sale" },
          select: { value: true },
        }),
      ]);
      if (
        typeof setting?.value !== "number" ||
        !Number.isSafeInteger(setting.value) ||
        setting.value < 1
      ) {
        throw new DomainError(
          "INVALID_TICKET_SALE_LIMIT",
          "La configuración max_tickets_per_sale no es válida.",
        );
      }

      return {
        id: departure.id,
        vesselName: departure.vessel.name,
        vesselKind: departure.vessel.kind,
        destinationDockName: departure.destinationDock.name,
        passengerCapacity: departure.passengerCapacity,
        occupiedSeats: departure.occupiedSeats,
        maxTicketsPerSale: setting.value,
        fares: fares.map((fare) => ({
          id: fare.id,
          category: fare.category,
          vehicleTypeId: fare.vehicleTypeId,
          vehicleTypeName: fare.vehicleType?.name ?? null,
          amountCents: Money.fromPesos(fare.amount).cents,
        })),
      };
    },

    async listCancellableBoardings(dockId, vesselKind) {
      const rows = await db.boarding.findMany({
        where: {
          status: "BOARDED",
          departure:
            vesselKind === "FERRY"
              ? { originDockId: dockId, vesselKind: "FERRY", status: "BOARDING" }
              : vesselKind === "BOAT"
                ? {
                    originDockId: dockId,
                    vesselKind: "BOAT",
                    status: { in: ["QUEUED", "BOARDING", "BOARDING_CLOSED"] },
                  }
                : {
                    originDockId: dockId,
                    OR: [
                      {
                        vesselKind: "BOAT",
                        status: { in: ["QUEUED", "BOARDING", "BOARDING_CLOSED"] },
                      },
                      { vesselKind: "FERRY", status: "BOARDING" },
                    ],
                  },
        },
        orderBy: [{ createdAt: "desc" }, { seatNumber: "desc" }],
        take: 100,
        select: {
          id: true,
          seatNumber: true,
          ticketCode: true,
          fareCategory: true,
          amountCharged: true,
          createdAt: true,
          passenger: { select: { fullName: true } },
          sale: {
            select: {
              paymentMethod: true,
              passengerId: true,
              passenger: { select: { fullName: true } },
            },
          },
          departure: {
            select: {
              status: true,
              vesselKind: true,
              vessel: { select: { name: true } },
              destinationDock: { select: { name: true } },
            },
          },
        },
      });
      return rows.map((row) => ({
        id: row.id,
        seatNumber: row.seatNumber,
        ticketCode: row.ticketCode,
        passengerName:
          row.passenger?.fullName ??
          (row.sale.passengerId && row.sale.passenger?.fullName
            ? `Acompañante de ${row.sale.passenger.fullName}`
            : null),
        createdAt: row.createdAt.toISOString(),
        fareCategory: row.fareCategory,
        amountCents: Money.fromPesos(row.amountCharged).cents,
        departureStatus: row.departure.status,
        vesselName: row.departure.vessel.name,
        vesselKind: row.departure.vesselKind,
        destinationDockName: row.departure.destinationDock.name,
        paymentMethod: row.sale.paymentMethod,
      }));
    },
  };
}
