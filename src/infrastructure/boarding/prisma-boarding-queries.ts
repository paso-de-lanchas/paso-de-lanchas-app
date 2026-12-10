import type {
  BoardingQueries,
  DockBoardingSummary,
  PassengerBoardingView,
  PassengerTripSummary,
  PassengerTripTicket,
} from "@/application/boarding/boarding-queries";
import { isDiscountActive } from "@/domain/account/discount";
import { passengerCancellationPolicy } from "@/domain/boarding/passenger-cancellation";
import {
  computeTripDurationMinutes,
  FINISHED_TRIP_VISIBILITY_MS,
  type PassengerDepartureStatus,
} from "@/domain/boarding/passenger-trip-status";
import type { FareCategory } from "@/domain/fares/fare";
import { estimateDeparture } from "@/domain/passenger-info/eta";
import { vehicleSpaceLabel } from "@/domain/fleet/vehicle-space";
import { Money } from "@/domain/shared/money";
import type { PrismaClient } from "@/generated/prisma/client";
import { prisma } from "@/infrastructure/db/prisma";

const ACTIVE_DEPARTURE = ["BOARDING", "BOARDING_CLOSED", "IN_TRANSIT"] as const;
const ACTIVE_TRIP_DEPARTURE = ["QUEUED", "BOARDING", "BOARDING_CLOSED", "IN_TRANSIT"] as const;

function firstNameOf(fullName: string | null | undefined): string | null {
  if (!fullName) return null;
  const first = fullName.trim().split(/\s+/)[0];
  return first || null;
}

function formatTicketVehicleLabel(
  vehicle: { plate: string | null; vehicleType: { name: string } } | null,
  fareCategory: FareCategory,
): string | null {
  if (vehicle) {
    const typeName = vehicle.vehicleType.name.toLowerCase();
    return vehicle.plate ? `${typeName} (${vehicle.plate})` : typeName;
  }
  if (fareCategory === "VEHICLE") {
    return "vehículo";
  }
  return null;
}

export function createPrismaBoardingQueries(db: PrismaClient = prisma): BoardingQueries {
  return {
    async findDockBoarding(dockId, vesselKind): Promise<DockBoardingSummary | null> {
      const departure = await db.departure.findFirst({
        where: {
          originDockId: dockId,
          status: "BOARDING",
          ...(vesselKind ? { vesselKind } : {}),
        },
        select: {
          id: true,
          passengerCapacity: true,
          occupiedSeats: true,
          vessel: { select: { name: true, kind: true } },
          destinationDock: { select: { name: true } },
          vehicleCapacity: {
            select: { space: true, capacity: true, occupied: true },
            orderBy: { space: "asc" },
          },
        },
      });
      if (!departure) return null;
      return {
        departureId: departure.id,
        vesselName: departure.vessel.name,
        vesselKind: departure.vessel.kind,
        destinationDockName: departure.destinationDock.name,
        passengerCapacity: departure.passengerCapacity,
        occupiedSeats: departure.occupiedSeats,
        vehicleSpaces: departure.vehicleCapacity.map((v) => ({
          space: v.space,
          label: vehicleSpaceLabel(v.space),
          capacity: v.capacity,
          occupied: v.occupied,
        })),
      };
    },

    async findCurrentPassengerBoarding(passengerId): Promise<PassengerBoardingView | null> {
      const now = new Date();
      const finishedCutoff = new Date(now.getTime() - FINISHED_TRIP_VISIBILITY_MS);

      const boarding = await db.boarding.findFirst({
        where: {
          AND: [
            { OR: [{ passengerId }, { sale: { passengerId } }] },
            {
              OR: [
                {
                  status: "BOARDED",
                  departure: { status: { in: [...ACTIVE_DEPARTURE] } },
                },
                {
                  status: "BOARDED",
                  departure: {
                    status: "FINISHED",
                    arrivedAt: { gte: finishedCutoff },
                  },
                },
                {
                  departure: {
                    status: "CANCELLED",
                    createdAt: { gte: finishedCutoff },
                  },
                },
              ],
            },
          ],
        },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          departureId: true,
          saleId: true,
          passengerId: true,
          seatNumber: true,
          fareCategory: true,
          amountCharged: true,
          createdAt: true,
          sale: {
            select: {
              channel: true,
              passengerId: true,
              passenger: { select: { wallet: { select: { balance: true } } } },
            },
          },
          passenger: { select: { wallet: { select: { balance: true } } } },
          vehicle: {
            select: {
              plate: true,
              brand: true,
              model: true,
              color: true,
              vehicleType: { select: { name: true } },
            },
          },
          departure: {
            select: {
              status: true,
              passengerCapacity: true,
              occupiedSeats: true,
              boardingStartedAt: true,
              departedAt: true,
              arrivedAt: true,
              vessel: { select: { name: true, kind: true, color: true } },
              driver: { select: { fullName: true } },
              originDock: { select: { name: true } },
              destinationDock: { select: { name: true } },
            },
          },
        },
      });
      if (!boarding) return null;
      const departure = boarding.departure;
      const eta =
        departure.status === "BOARDING"
          ? estimateDeparture(
              departure.passengerCapacity,
              departure.occupiedSeats,
              departure.boardingStartedAt,
              now,
            )
          : null;
      const walletBalance =
        boarding.passenger?.wallet?.balance ?? boarding.sale.passenger?.wallet?.balance;
      let discountAlreadyInUse = false;
      if (
        boarding.passengerId === passengerId &&
        boarding.fareCategory === "GENERAL" &&
        departure.vessel.kind === "BOAT" &&
        departure.status !== "FINISHED" &&
        departure.status !== "CANCELLED"
      ) {
        const [approvedDiscount, otherDiscountedCount] = await Promise.all([
          db.discountRequest.findFirst({
            where: { userId: passengerId, status: "APPROVED" },
            orderBy: [{ reviewedAt: "desc" }, { createdAt: "desc" }],
            select: { discountType: true, status: true, validUntil: true },
          }),
          db.boarding.count({
            where: {
              id: { not: boarding.id },
              passengerId,
              status: { not: "CANCELLED" },
              fareCategory: { in: ["STUDENT", "INAPAM"] },
              departure: { status: { notIn: ["FINISHED", "CANCELLED"] } },
            },
          }),
        ]);
        discountAlreadyInUse =
          otherDiscountedCount > 0 &&
          approvedDiscount !== null &&
          isDiscountActive(approvedDiscount, now);
      }
      const departureBoardings = await db.boarding.findMany({
        where: {
          departureId: boarding.departureId,
          status: { not: "CANCELLED" },
          OR: [{ passengerId }, { sale: { passengerId } }],
        },
        orderBy: { seatNumber: "asc" },
        select: {
          saleId: true,
          seatNumber: true,
          amountCharged: true,
          fareCategory: true,
          status: true,
          vehicle: {
            select: {
              plate: true,
              vehicleType: { select: { name: true } },
            },
          },
          sale: { select: { channel: true, passengerId: true } },
        },
      });
      const activeSeats =
        departureBoardings.length > 0
          ? departureBoardings.map((b) => b.seatNumber)
          : [boarding.seatNumber];
      const activeTotalCents =
        departureBoardings.length > 0
          ? departureBoardings.reduce((sum, b) => sum + Money.fromPesos(b.amountCharged).cents, 0)
          : Money.fromPesos(boarding.amountCharged).cents;
      const ownedQrBoardings = departureBoardings.filter(
        (b) =>
          b.status === "BOARDED" &&
          b.sale.channel === "QR_BALANCE" &&
          b.sale.passengerId === passengerId,
      );
      const isOwnedQrSale =
        ownedQrBoardings.length > 0 ||
        (boarding.sale.channel === "QR_BALANCE" && boarding.sale.passengerId === passengerId);
      const ownedSaleId = ownedQrBoardings[0]?.saleId ?? boarding.saleId;
      const activeTickets: PassengerTripTicket[] = ownedQrBoardings.map((b) => ({
        amountCents: Money.fromPesos(b.amountCharged).cents,
        seatNumber: b.seatNumber,
        fareCategory: b.fareCategory,
        vehicleLabel: formatTicketVehicleLabel(b.vehicle, b.fareCategory),
      }));

      return {
        boardingId: boarding.id,
        ...(isOwnedQrSale ? { saleId: ownedSaleId, tickets: activeTickets } : {}),
        seatNumber: boarding.seatNumber,
        ticketCount: activeSeats.length,
        seats: activeSeats,
        totalCents: activeTotalCents,
        vesselName: departure.vessel.name,
        vesselKind: departure.vessel.kind,
        vesselColor: departure.vessel.color,
        passengerCapacity: departure.passengerCapacity,
        occupiedSeats: departure.occupiedSeats,
        originDockName: departure.originDock.name,
        destinationDockName: departure.destinationDock.name,
        driverFirstName: firstNameOf(departure.driver?.fullName),
        fareCategory: boarding.fareCategory,
        discountAlreadyInUse,
        amountCents: Money.fromPesos(boarding.amountCharged).cents,
        balanceAfterCents:
          walletBalance !== undefined ? Money.fromPesos(walletBalance).cents : null,
        departureStatus: departure.status as PassengerDepartureStatus,
        boardedAt: boarding.createdAt.toISOString(),
        departedAt: departure.departedAt ? departure.departedAt.toISOString() : null,
        arrivedAt: departure.arrivedAt ? departure.arrivedAt.toISOString() : null,
        durationMinutes: computeTripDurationMinutes(departure.departedAt, departure.arrivedAt),
        vehiclePlate: boarding.vehicle?.plate ?? null,
        vehicleTypeName: boarding.vehicle?.vehicleType.name ?? null,
        vehicleColor: boarding.vehicle?.color ?? null,
        vehicleBrand: boarding.vehicle?.brand ?? null,
        vehicleModel: boarding.vehicle?.model ?? null,
        estimatedDepartureMinutes: eta?.minutesRemaining ?? null,
        estimatedDepartureLabel: eta && eta.minutesRemaining !== null ? eta.label : null,
      };
    },

    async findActivePassengerTrips(passengerId): Promise<PassengerTripSummary[]> {
      const rows = await db.boarding.findMany({
        where: {
          status: "BOARDED",
          departure: { status: { in: [...ACTIVE_TRIP_DEPARTURE] } },
          OR: [{ passengerId }, { sale: { passengerId } }],
        },
        orderBy: [{ createdAt: "desc" }, { seatNumber: "asc" }],
        select: {
          saleId: true,
          departureId: true,
          seatNumber: true,
          fareCategory: true,
          amountCharged: true,
          createdAt: true,
          vehicle: {
            select: {
              plate: true,
              vehicleType: { select: { name: true } },
            },
          },
          sale: { select: { channel: true, passengerId: true, createdAt: true } },
          departure: {
            select: {
              status: true,
              vesselKind: true,
              vessel: { select: { name: true, code: true } },
              originDock: { select: { name: true } },
              destinationDock: { select: { name: true } },
            },
          },
        },
      });

      const byDeparture = new Map<
        string,
        {
          saleId: string;
          departureId: string;
          vesselName: string;
          vesselCode: string;
          vesselKind: "BOAT" | "FERRY";
          originDockName: string;
          destinationDockName: string;
          departureStatus: PassengerTripSummary["departureStatus"];
          boardedAt: Date;
          isOwnedQrSale: boolean;
          tickets: PassengerTripTicket[];
        }
      >();

      for (const row of rows) {
        const ticket: PassengerTripTicket = {
          amountCents: Money.fromPesos(row.amountCharged).cents,
          seatNumber: row.seatNumber,
          fareCategory: row.fareCategory,
          vehicleLabel: formatTicketVehicleLabel(row.vehicle, row.fareCategory),
        };
        const rowOwnedQrSale =
          row.sale.channel === "QR_BALANCE" && row.sale.passengerId === passengerId;
        const existing = byDeparture.get(row.departureId);
        if (existing) {
          existing.tickets.push(ticket);
          if (row.createdAt > existing.boardedAt) {
            existing.boardedAt = row.createdAt;
          }
          if (rowOwnedQrSale && !existing.isOwnedQrSale) {
            existing.isOwnedQrSale = true;
            existing.saleId = row.saleId;
          }
        } else {
          byDeparture.set(row.departureId, {
            saleId: row.saleId,
            departureId: row.departureId,
            vesselName: row.departure.vessel.name,
            vesselCode: row.departure.vessel.code,
            vesselKind: row.departure.vesselKind,
            originDockName: row.departure.originDock.name,
            destinationDockName: row.departure.destinationDock.name,
            departureStatus: row.departure.status as PassengerTripSummary["departureStatus"],
            boardedAt: row.createdAt,
            isOwnedQrSale: rowOwnedQrSale,
            tickets: [ticket],
          });
        }
      }

      return Array.from(byDeparture.values())
        .sort((a, b) => b.boardedAt.getTime() - a.boardedAt.getTime())
        .map((group) => {
          const orderedTickets = [...group.tickets].sort((a, b) => a.seatNumber - b.seatNumber);
          const policy = passengerCancellationPolicy({
            vesselKind: group.vesselKind,
            departureStatus: group.departureStatus,
          });
          return {
            saleId: group.saleId,
            departureId: group.departureId,
            vesselName: group.vesselName,
            vesselCode: group.vesselCode,
            vesselKind: group.vesselKind,
            originDockName: group.originDockName,
            destinationDockName: group.destinationDockName,
            departureStatus: group.departureStatus,
            seats: orderedTickets.map((t) => t.seatNumber),
            ticketCount: orderedTickets.length,
            totalCents: orderedTickets.reduce((sum, t) => sum + t.amountCents, 0),
            boardedAt: group.boardedAt.toISOString(),
            tickets: orderedTickets,
            cancellation:
              group.isOwnedQrSale && policy.allowed
                ? { allowed: true, refund: policy.refund }
                : { allowed: false, refund: false },
          };
        });
    },
  };
}
