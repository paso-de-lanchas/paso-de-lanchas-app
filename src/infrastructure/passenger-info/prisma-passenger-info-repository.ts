import type {
  CurrentFareRow,
  DocksLiveSnapshot,
  DockServiceHourRow,
  PaginatedTripsResult,
  PassengerInfoRepository,
} from "@/application/passenger-info/ports";
import { DEFAULT_MAX_BOARDING_MINUTES } from "@/domain/schedule/boarding-timeout";
import type { ServiceOverrideType } from "@/domain/schedule/service-hours";
import { Money } from "@/domain/shared/money";
import { prisma } from "@/infrastructure/db/prisma";

const DEFAULT_CROSSING_MINUTES = 10;

function parsePositiveMinutesSetting(raw: unknown, fallback: number): number {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    return Math.round(raw);
  }
  if (raw && typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    const candidate = obj.minutes ?? obj.value ?? obj.maxBoardingMinutes;
    if (typeof candidate === "number" && Number.isFinite(candidate) && candidate > 0) {
      return Math.round(candidate);
    }
  }
  const asNum = Number(raw);
  if (Number.isFinite(asNum) && asNum > 0) {
    return Math.round(asNum);
  }
  return fallback;
}

export class PrismaPassengerInfoRepository implements PassengerInfoRepository {
  async getDocksLiveSnapshot(now = new Date()): Promise<DocksLiveSnapshot> {
    const [docks, boardingRows, queuedRows, inboundRows, settings, serviceHours, activeOverrides] =
      await Promise.all([
        prisma.dock.findMany({
          select: {
            id: true,
            code: true,
            name: true,
          },
          orderBy: { code: "asc" },
        }),
        prisma.departure.findMany({
          where: {
            status: { in: ["BOARDING", "BOARDING_CLOSED"] },
            vessel: { status: "ACTIVE" },
          },
          select: {
            id: true,
            originDockId: true,
            status: true,
            passengerCapacity: true,
            occupiedSeats: true,
            boardingStartedAt: true,
            vessel: {
              select: {
                name: true,
                kind: true,
                color: true,
                photoUrl: true,
              },
            },
            driver: {
              select: {
                fullName: true,
              },
            },
          },
          orderBy: [{ boardingStartedAt: "asc" }, { createdAt: "asc" }],
        }),
        prisma.departure.findMany({
          where: {
            status: "QUEUED",
            vessel: { status: "ACTIVE" },
          },
          select: {
            id: true,
            originDockId: true,
            queuePosition: true,
            passengerCapacity: true,
            arrivalConfirmedAt: true,
            vessel: {
              select: {
                code: true,
                name: true,
                kind: true,
                color: true,
              },
            },
          },
          orderBy: [{ queuePosition: "asc" }, { createdAt: "asc" }],
        }),
        prisma.departure.findMany({
          where: {
            status: "IN_TRANSIT",
            vessel: { status: "ACTIVE" },
          },
          select: {
            id: true,
            destinationDockId: true,
            departedAt: true,
            originDock: {
              select: {
                name: true,
              },
            },
            vessel: {
              select: {
                name: true,
                kind: true,
                color: true,
                photoUrl: true,
              },
            },
          },
          orderBy: [{ departedAt: "asc" }, { createdAt: "asc" }],
        }),
        prisma.systemSetting.findMany({
          where: { key: { in: ["crossing_minutes", "max_boarding_minutes"] } },
          select: { key: true, value: true },
        }),
        prisma.serviceHour.findMany({
          select: {
            dockId: true,
            weekday: true,
            opensAt: true,
            closesAt: true,
          },
        }),
        prisma.dockServiceOverride.findMany({
          where: {
            startsAt: { lte: now },
            OR: [{ endsAt: null }, { endsAt: { gt: now } }],
          },
          select: {
            dockId: true,
            type: true,
            reason: true,
            startsAt: true,
            endsAt: true,
          },
        }),
      ]);

    const settingsMap = new Map(settings.map((s) => [s.key, s.value]));
    const crossingMinutes = parsePositiveMinutesSetting(
      settingsMap.get("crossing_minutes"),
      DEFAULT_CROSSING_MINUTES,
    );
    const maxBoardingMinutes = parsePositiveMinutesSetting(
      settingsMap.get("max_boarding_minutes"),
      DEFAULT_MAX_BOARDING_MINUTES,
    );

    return {
      docks,
      boardingDepartures: boardingRows.map((row) => ({
        id: row.id,
        originDockId: row.originDockId,
        status: row.status === "BOARDING_CLOSED" ? "BOARDING_CLOSED" : "BOARDING",
        vesselName: row.vessel.name,
        vesselKind: row.vessel.kind,
        vesselColor: row.vessel.color,
        vesselPhotoUrl: row.vessel.photoUrl,
        passengerCapacity: row.passengerCapacity,
        occupiedSeats: row.occupiedSeats,
        boardingStartedAt: row.boardingStartedAt,
        driverName: row.driver?.fullName ?? null,
      })),
      queuedDepartures: queuedRows.map((row, idx) => ({
        id: row.id,
        originDockId: row.originDockId,
        queuePosition: row.queuePosition ?? idx + 1,
        vesselCode: row.vessel.code,
        vesselName: row.vessel.name,
        vesselKind: row.vessel.kind,
        vesselColor: row.vessel.color,
        passengerCapacity: row.passengerCapacity,
        arrivalConfirmedAt: row.arrivalConfirmedAt,
      })),
      inboundDepartures: inboundRows.map((row) => ({
        id: row.id,
        destinationDockId: row.destinationDockId,
        originDockName: row.originDock.name,
        vesselName: row.vessel.name,
        vesselKind: row.vessel.kind,
        vesselColor: row.vessel.color,
        vesselPhotoUrl: row.vessel.photoUrl,
        departedAt: row.departedAt,
      })),
      crossingMinutes,
      maxBoardingMinutes,
      serviceHours: serviceHours.map((h) => ({
        dockId: h.dockId,
        weekday: h.weekday,
        opensAt: h.opensAt,
        closesAt: h.closesAt,
      })),
      activeOverrides: activeOverrides.map((o) => ({
        dockId: o.dockId,
        type: o.type as ServiceOverrideType,
        reason: o.reason,
        startsAt: o.startsAt,
        endsAt: o.endsAt,
      })),
    };
  }

  async getServiceHours(): Promise<DockServiceHourRow[]> {
    const rows = await prisma.serviceHour.findMany({
      select: {
        dockId: true,
        weekday: true,
        opensAt: true,
        closesAt: true,
        dock: {
          select: {
            code: true,
            name: true,
          },
        },
      },
      orderBy: [{ dock: { code: "asc" } }, { weekday: "asc" }],
    });

    return rows.map((row) => ({
      dockId: row.dockId,
      dockCode: row.dock.code,
      dockName: row.dock.name,
      weekday: row.weekday,
      opensAt: row.opensAt,
      closesAt: row.closesAt,
    }));
  }

  async getCurrentFares(at: Date): Promise<CurrentFareRow[]> {
    const rows = await prisma.fare.findMany({
      where: {
        validFrom: { lte: at },
        OR: [{ validTo: null }, { validTo: { gt: at } }],
      },
      select: {
        id: true,
        vesselKind: true,
        category: true,
        vehicleTypeId: true,
        amount: true,
        vehicleType: {
          select: {
            name: true,
          },
        },
      },
      orderBy: [{ vesselKind: "asc" }, { category: "asc" }, { vehicleTypeId: "asc" }],
    });

    return rows.map((row) => ({
      id: row.id,
      vesselKind: row.vesselKind,
      category: row.category,
      vehicleTypeId: row.vehicleTypeId,
      vehicleTypeName: row.vehicleType?.name ?? null,
      amountCents: Money.fromPesos(row.amount).cents,
    }));
  }

  async listPassengerTrips(
    passengerId: string,
    page: number,
    pageSize: number,
  ): Promise<PaginatedTripsResult> {
    const skip = (page - 1) * pageSize;

    const [totalItems, rows] = await Promise.all([
      prisma.boarding.count({
        where: { passengerId },
      }),
      prisma.boarding.findMany({
        where: { passengerId },
        select: {
          id: true,
          createdAt: true,
          seatNumber: true,
          fareCategory: true,
          amountCharged: true,
          status: true,
          departure: {
            select: {
              originDock: { select: { name: true } },
              destinationDock: { select: { name: true } },
              vessel: { select: { name: true, kind: true } },
            },
          },
          vehicle: {
            select: { plate: true },
          },
        },
        orderBy: { createdAt: "desc" },
        skip,
        take: pageSize,
      }),
    ]);

    return {
      totalItems,
      rows: rows.map((row) => ({
        id: row.id,
        createdAt: row.createdAt,
        originDockName: row.departure.originDock.name,
        destinationDockName: row.departure.destinationDock.name,
        vesselName: row.departure.vessel.name,
        vesselKind: row.departure.vessel.kind,
        seatNumber: row.seatNumber,
        fareCategory: row.fareCategory,
        vehiclePlate: row.vehicle?.plate ?? null,
        amountChargedCents: Money.fromPesos(row.amountCharged).cents,
        status: row.status,
      })),
    };
  }
}
