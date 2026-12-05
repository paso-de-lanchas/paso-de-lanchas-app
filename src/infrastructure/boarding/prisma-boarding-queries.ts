import type {
  BoardingQueries,
  DockBoardingSummary,
  PassengerBoardingView,
} from "@/application/boarding/boarding-queries";
import { isDiscountActive } from "@/domain/account/discount";
import { estimateDeparture } from "@/domain/passenger-info/eta";
import { Money } from "@/domain/shared/money";
import type { PrismaClient } from "@/generated/prisma/client";
import { prisma } from "@/infrastructure/db/prisma";

const ACTIVE_DEPARTURE = ["BOARDING", "BOARDING_CLOSED", "IN_TRANSIT"] as const;

function firstNameOf(fullName: string | null | undefined): string | null {
  if (!fullName) return null;
  const first = fullName.trim().split(/\s+/)[0];
  return first || null;
}

export function createPrismaBoardingQueries(db: PrismaClient = prisma): BoardingQueries {
  return {
    async findDockBoarding(dockId): Promise<DockBoardingSummary | null> {
      const departure = await db.departure.findFirst({
        where: { originDockId: dockId, status: "BOARDING" },
        select: {
          id: true,
          passengerCapacity: true,
          occupiedSeats: true,
          vessel: { select: { name: true, kind: true } },
          destinationDock: { select: { name: true } },
          vehicleCapacity: {
            select: { capacity: true, occupied: true, vehicleType: { select: { name: true } } },
            orderBy: { vehicleTypeId: "asc" },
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
          vehicleTypeName: v.vehicleType.name,
          capacity: v.capacity,
          occupied: v.occupied,
        })),
      };
    },

    async findCurrentPassengerBoarding(passengerId): Promise<PassengerBoardingView | null> {
      const boarding = await db.boarding.findFirst({
        where: {
          passengerId,
          status: "BOARDED",
          departure: { status: { in: [...ACTIVE_DEPARTURE] } },
        },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          seatNumber: true,
          fareCategory: true,
          amountCharged: true,
          createdAt: true,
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
              new Date(),
            )
          : null;
      const walletBalance = boarding.passenger?.wallet?.balance;
      let discountAlreadyInUse = false;
      if (boarding.fareCategory === "GENERAL" && departure.vessel.kind === "BOAT") {
        const now = new Date();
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
      return {
        boardingId: boarding.id,
        seatNumber: boarding.seatNumber,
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
        departureStatus: departure.status as PassengerBoardingView["departureStatus"],
        boardedAt: boarding.createdAt.toISOString(),
        vehiclePlate: boarding.vehicle?.plate ?? null,
        vehicleTypeName: boarding.vehicle?.vehicleType.name ?? null,
        vehicleColor: boarding.vehicle?.color ?? null,
        vehicleBrand: boarding.vehicle?.brand ?? null,
        vehicleModel: boarding.vehicle?.model ?? null,
        estimatedDepartureMinutes: eta?.minutesRemaining ?? null,
        estimatedDepartureLabel: eta && eta.minutesRemaining !== null ? eta.label : null,
      };
    },
  };
}
