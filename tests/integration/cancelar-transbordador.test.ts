/**
 * Pruebas de integración contra PostgreSQL de pruebas (puerto 5435) para la regla
 * de cancelación en transbordador (Tarea 35):
 * 1. Pasajero con vehículo + 1 acompañante a pie en transbordador BOARDING cancela 2 boletos
 *    desde la app → saldo igual, refund_method = NONE, ocupación y espacio de vehículo liberados.
 * 2. Venta en efectivo de transbordador cancelada en taquilla (BOARDING) → sin devolución
 *    (refund_method = NONE, refund_cash_shift_id = null), espacio liberado y el corte de caja no la resta.
 * 3. Transbordador con abordaje cerrado (BOARDING_CLOSED) → se rechaza en app y taquilla con
 *    FERRY_ONLY_WHILE_BOARDING y no se ofrece en listCancellableBoardings.
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createCancelBoarding } from "@/application/boarding/cancel-boarding";
import { createCancelMyTickets } from "@/application/boarding/cancel-my-tickets";
import { Money } from "@/domain/shared/money";
import { PrismaClient } from "@/generated/prisma/client";
import { PrismaBoardingStore } from "@/infrastructure/boarding/prisma-boarding-store";
import { createPrismaTicketOfficeQueries } from "@/infrastructure/boarding/prisma-ticket-office-queries";
import { PrismaCashShiftRepository } from "@/infrastructure/cash/prisma-cash-shift-repository";

const url = process.env.DATABASE_URL_TEST;
const prisma = url ? new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) }) : null;

describe.skipIf(!prisma)("cancelar boletos en transbordador (integración PostgreSQL)", () => {
  const db = prisma!;
  const createdDockIds: string[] = [];
  const createdVesselIds: string[] = [];
  const createdDepartureIds: string[] = [];
  const createdSaleIds: string[] = [];
  const createdCashShiftIds: string[] = [];
  const createdVehicleIds: string[] = [];
  const createdFareIds: string[] = [];
  const createdDeviceIds: string[] = [];
  const createdUserIds: string[] = [];

  let originDockId: string;
  let destDockId: string;
  let adminUserId: string;
  let passengerId: string;
  let deviceId: string;
  let carVehicleTypeId: number;
  let ferryPedFareId: string;
  let ferryPedFarePesos: string;
  let ferryVehFareId: string;
  let ferryVehFarePesos: string;
  let seq = 0;

  const suffix = `${Date.now()}-${process.pid}`;
  const shortTail = `${String(Date.now()).slice(-4)}${String(process.pid).slice(-2)}`;

  async function ensureFerryFare(
    category: "PEDESTRIAN" | "VEHICLE",
    vehicleTypeId: number | null,
    fallbackAmount: string,
  ): Promise<{ id: string; amount: string }> {
    const now = new Date();
    const existing = await db.fare.findFirst({
      where: {
        vesselKind: "FERRY",
        category,
        vehicleTypeId,
        validFrom: { lte: now },
        OR: [{ validTo: null }, { validTo: { gt: now } }],
      },
      select: { id: true, amount: true },
    });
    if (existing) {
      return { id: existing.id, amount: existing.amount.toString() };
    }
    const created = await db.fare.create({
      data: {
        vesselKind: "FERRY",
        category,
        vehicleTypeId,
        amount: fallbackAmount,
        validFrom: new Date(now.getTime() - 60_000),
        createdById: adminUserId,
      },
      select: { id: true, amount: true },
    });
    createdFareIds.push(created.id);
    return { id: created.id, amount: created.amount.toString() };
  }

  async function createFerryVessel(capacity = 40) {
    seq += 1;
    const vessel = await db.vessel.create({
      data: {
        code: `FT${seq}${shortTail}`.slice(0, 10),
        name: `Transbordador Cancel ${seq}`,
        kind: "FERRY",
        registration: `MAT-FT-${seq}-${suffix}`.slice(0, 30),
        passengerCapacity: capacity,
        status: "ACTIVE",
      },
      select: { id: true },
    });
    createdVesselIds.push(vessel.id);
    return vessel;
  }

  beforeAll(async () => {
    const [originDock, destDock] = await Promise.all([
      db.dock.create({
        data: {
          code: `FO${shortTail}`.slice(0, 10),
          name: "Muelle Ferry Origen",
          latitude: "18.145843",
          longitude: "-94.410690",
        },
        select: { id: true },
      }),
      db.dock.create({
        data: {
          code: `FD${shortTail}`.slice(0, 10),
          name: "Muelle Ferry Destino",
          latitude: "18.149288",
          longitude: "-94.406965",
        },
        select: { id: true },
      }),
    ]);
    originDockId = originDock.id;
    destDockId = destDock.id;
    createdDockIds.push(originDockId, destDockId);

    const [admin, passenger] = await Promise.all([
      db.user.create({
        data: {
          email: `admin-ferry-cancel-${suffix}@pasolanchas.test`,
          fullName: "Admin Ferry Cancel",
          passwordHash: "x",
          role: "ADMIN",
          status: "ACTIVE",
          dockId: originDockId,
        },
        select: { id: true },
      }),
      db.user.create({
        data: {
          email: `pasajero-ferry-cancel-${suffix}@pasolanchas.test`,
          fullName: "Pasajero Ferry Cancel",
          passwordHash: "x",
          role: "PASSENGER",
          status: "ACTIVE",
          wallet: { create: { balance: "200.00" } },
        },
        select: { id: true },
      }),
    ]);
    adminUserId = admin.id;
    passengerId = passenger.id;
    createdUserIds.push(adminUserId, passengerId);

    const device = await db.authorizedDevice.create({
      data: {
        dockId: originDockId,
        name: "Equipo Ferry Cancel",
        deviceTokenHash: `hash-ferry-cancel-${suffix}`,
        status: "APPROVED",
        requestedById: adminUserId,
        approvedById: adminUserId,
        approvedAt: new Date(),
      },
      select: { id: true },
    });
    deviceId = device.id;
    createdDeviceIds.push(deviceId);

    const carType =
      (await db.vehicleType.findFirst({
        where: { space: "CAR", active: true },
        select: { id: true },
      })) ??
      (await db.vehicleType.create({
        data: { name: `AutoTest-${shortTail}`.slice(0, 40), space: "CAR", active: true },
        select: { id: true },
      }));
    carVehicleTypeId = carType.id;

    const [ped, veh] = await Promise.all([
      ensureFerryFare("PEDESTRIAN", null, "2.00"),
      ensureFerryFare("VEHICLE", carVehicleTypeId, "60.00"),
    ]);
    ferryPedFareId = ped.id;
    ferryPedFarePesos = ped.amount;
    ferryVehFareId = veh.id;
    ferryVehFarePesos = veh.amount;
  });

  afterAll(async () => {
    if (createdDepartureIds.length > 0) {
      await db.boarding.deleteMany({ where: { departureId: { in: createdDepartureIds } } });
    }
    if (createdSaleIds.length > 0) {
      await db.walletTransaction.deleteMany({ where: { saleId: { in: createdSaleIds } } });
      await db.sale.deleteMany({ where: { id: { in: createdSaleIds } } });
    }
    if (createdCashShiftIds.length > 0) {
      await db.walletTransaction.deleteMany({
        where: { cashShiftId: { in: createdCashShiftIds } },
      });
      await db.cashShift.deleteMany({ where: { id: { in: createdCashShiftIds } } });
    }
    if (createdUserIds.length > 0) {
      await db.notification.deleteMany({ where: { userId: { in: createdUserIds } } });
      await db.walletTransaction.deleteMany({
        where: { wallet: { userId: { in: createdUserIds } } },
      });
      await db.wallet.deleteMany({ where: { userId: { in: createdUserIds } } });
    }
    if (createdVehicleIds.length > 0) {
      await db.vehicle.deleteMany({ where: { id: { in: createdVehicleIds } } });
    }
    if (createdFareIds.length > 0) {
      await db.fare.deleteMany({ where: { id: { in: createdFareIds } } });
    }
    if (createdDepartureIds.length > 0) {
      await db.departure.deleteMany({ where: { id: { in: createdDepartureIds } } });
    }
    if (createdVesselIds.length > 0) {
      await db.vessel.deleteMany({ where: { id: { in: createdVesselIds } } });
    }
    // Las computadoras tampoco se borran: la bitácora (solo inserción) las referencia.
    // Los usuarios no se borran: la bitácora (solo inserción) los referencia.
    if (createdDockIds.length > 0) {
      await db.dock.deleteMany({ where: { id: { in: createdDockIds } } });
    }
    await db.$disconnect();
  });

  it("pasajero con vehículo + 1 acompañante en transbordador abordando cancela 2 boletos sin reembolso y libera lugar y espacio de vehículo", async () => {
    const vessel = await createFerryVessel(40);
    const now = new Date();
    const dep = await db.departure.create({
      data: {
        vesselId: vessel.id,
        vesselKind: "FERRY",
        originDockId,
        destinationDockId: destDockId,
        status: "BOARDING",
        passengerCapacity: 40,
        occupiedSeats: 2,
        arrivalConfirmedAt: now,
        boardingStartedAt: now,
        vehicleCapacity: {
          create: [{ space: "CAR", capacity: 15, occupied: 1 }],
        },
      },
      select: { id: true },
    });
    createdDepartureIds.push(dep.id);

    const vehicle = await db.vehicle.create({
      data: {
        ownerId: passengerId,
        vehicleTypeId: carVehicleTypeId,
        brand: "Nissan",
        model: "Versa",
        color: "Blanco",
        plate: `FT${shortTail}`.slice(0, 10),
      },
      select: { id: true },
    });
    createdVehicleIds.push(vehicle.id);

    const totalCents =
      Money.fromPesos(ferryVehFarePesos).cents + Money.fromPesos(ferryPedFarePesos).cents;
    const sale = await db.sale.create({
      data: {
        channel: "QR_BALANCE",
        passengerId,
        registeredById: adminUserId,
        deviceId,
        paymentMethod: "BALANCE",
        ticketCount: 2,
        totalAmount: Money.fromCents(totalCents).toDecimalString(),
      },
      select: { id: true },
    });
    createdSaleIds.push(sale.id);

    await db.boarding.createMany({
      data: [
        {
          departureId: dep.id,
          saleId: sale.id,
          passengerId,
          vehicleId: vehicle.id,
          seatNumber: 1,
          fareId: ferryVehFareId,
          fareCategory: "VEHICLE",
          amountCharged: ferryVehFarePesos,
          status: "BOARDED",
        },
        {
          departureId: dep.id,
          saleId: sale.id,
          passengerId: null,
          vehicleId: null,
          seatNumber: 2,
          fareId: ferryPedFareId,
          fareCategory: "PEDESTRIAN",
          amountCharged: ferryPedFarePesos,
          status: "BOARDED",
        },
      ],
    });

    const walletBefore = await db.wallet.findUniqueOrThrow({ where: { userId: passengerId } });
    const cancel = createCancelMyTickets({ store: new PrismaBoardingStore(db) });

    const res = await cancel({ saleId: sale.id, count: 2 }, passengerId);
    expect(res).toMatchObject({
      vesselKind: "FERRY",
      cancelledCount: 2,
      refundCents: 0,
      seats: [1, 2],
      remainingCount: 0,
    });

    const [walletAfter, depAfter, spaceAfter, boardingsAfter] = await Promise.all([
      db.wallet.findUniqueOrThrow({ where: { userId: passengerId } }),
      db.departure.findUniqueOrThrow({ where: { id: dep.id } }),
      db.departureVehicleSpaceCapacity.findUniqueOrThrow({
        where: { departureId_space: { departureId: dep.id, space: "CAR" } },
      }),
      db.boarding.findMany({ where: { saleId: sale.id }, orderBy: { seatNumber: "asc" } }),
    ]);

    expect(Money.fromPesos(walletAfter.balance).cents).toBe(
      Money.fromPesos(walletBefore.balance).cents,
    );
    expect(depAfter.occupiedSeats).toBe(0);
    expect(spaceAfter.occupied).toBe(0);
    for (const b of boardingsAfter) {
      expect(b.status).toBe("CANCELLED");
      expect(b.refundMethod).toBe("NONE");
      expect(Money.fromPesos(b.refundedAmount ?? "0").cents).toBe(0);
      expect(b.cancelledById).toBe(passengerId);
      expect(b.cancelledAt).not.toBeNull();
    }
    expect(res.notifications[0]?.draft.body).toContain("En el transbordador no hay reembolso.");

    await db.departure.update({
      where: { id: dep.id },
      data: { status: "FINISHED", arrivedAt: new Date() },
    });
  });

  it("venta en efectivo de transbordador cancelada en taquilla: sin devolución y el corte de caja no la resta", async () => {
    const vessel = await createFerryVessel(40);
    const now = new Date();
    const dep = await db.departure.create({
      data: {
        vesselId: vessel.id,
        vesselKind: "FERRY",
        originDockId,
        destinationDockId: destDockId,
        status: "BOARDING",
        passengerCapacity: 40,
        occupiedSeats: 1,
        arrivalConfirmedAt: now,
        boardingStartedAt: now,
        vehicleCapacity: {
          create: [{ space: "CAR", capacity: 15, occupied: 1 }],
        },
      },
      select: { id: true },
    });
    createdDepartureIds.push(dep.id);

    const cashShift = await db.cashShift.create({
      data: {
        adminId: adminUserId,
        dockId: originDockId,
        deviceId,
        openedAt: now,
      },
      select: { id: true },
    });
    createdCashShiftIds.push(cashShift.id);

    const sale = await db.sale.create({
      data: {
        channel: "TICKET_OFFICE",
        registeredById: adminUserId,
        deviceId,
        cashShiftId: cashShift.id,
        paymentMethod: "CASH",
        ticketCount: 1,
        totalAmount: ferryVehFarePesos,
      },
      select: { id: true },
    });
    createdSaleIds.push(sale.id);

    const boarding = await db.boarding.create({
      data: {
        departureId: dep.id,
        saleId: sale.id,
        seatNumber: 1,
        fareId: ferryVehFareId,
        fareCategory: "VEHICLE",
        amountCharged: ferryVehFarePesos,
        status: "BOARDED",
      },
      select: { id: true },
    });

    const cashRepo = new PrismaCashShiftRepository(db);
    const shiftBefore = await cashRepo.findOpenShift(adminUserId);
    const expectedCashCents = Money.fromPesos(ferryVehFarePesos).cents;
    expect(shiftBefore?.cut.ticketSales.amount.cents).toBe(expectedCashCents);
    expect(shiftBefore?.cut.cashRefunds.amount.cents).toBe(0);
    expect(shiftBefore?.cut.total.cents).toBe(expectedCashCents);

    const cancelBoarding = createCancelBoarding({ store: new PrismaBoardingStore(db) });
    const res = await cancelBoarding(
      { boardingId: boarding.id, reason: "Pasajero se arrepintió" },
      { adminId: adminUserId, dockId: originDockId, deviceId },
    );
    expect(res).toMatchObject({
      vesselKind: "FERRY",
      refunded: false,
      refundMethod: "NONE",
      refundedAmountCents: 0,
    });

    const [boardingAfter, depAfter, spaceAfter, shiftAfter] = await Promise.all([
      db.boarding.findUniqueOrThrow({ where: { id: boarding.id } }),
      db.departure.findUniqueOrThrow({ where: { id: dep.id } }),
      db.departureVehicleSpaceCapacity.findUniqueOrThrow({
        where: { departureId_space: { departureId: dep.id, space: "CAR" } },
      }),
      cashRepo.findOpenShift(adminUserId),
    ]);

    expect(boardingAfter.status).toBe("CANCELLED");
    expect(boardingAfter.refundMethod).toBe("NONE");
    expect(Money.fromPesos(boardingAfter.refundedAmount ?? "0").cents).toBe(0);
    expect(boardingAfter.refundCashShiftId).toBeNull();
    expect(depAfter.occupiedSeats).toBe(0);
    expect(spaceAfter.occupied).toBe(0);

    // El corte de caja NO resta la cancelación sin devolución.
    expect(shiftAfter?.cut.ticketSales.amount.cents).toBe(expectedCashCents);
    expect(shiftAfter?.cut.cashRefunds.amount.cents).toBe(0);
    expect(shiftAfter?.cut.total.cents).toBe(expectedCashCents);

    await db.departure.update({
      where: { id: dep.id },
      data: { status: "FINISHED", arrivedAt: new Date() },
    });
  });

  it("con el abordaje cerrado en transbordador se rechaza en app y taquilla y no se lista en taquilla", async () => {
    const vessel = await createFerryVessel(40);
    const now = new Date();
    const dep = await db.departure.create({
      data: {
        vesselId: vessel.id,
        vesselKind: "FERRY",
        originDockId,
        destinationDockId: destDockId,
        status: "BOARDING_CLOSED",
        passengerCapacity: 40,
        occupiedSeats: 1,
        arrivalConfirmedAt: now,
        boardingStartedAt: now,
        boardingClosedAt: now,
      },
      select: { id: true },
    });
    createdDepartureIds.push(dep.id);

    const sale = await db.sale.create({
      data: {
        channel: "QR_BALANCE",
        passengerId,
        registeredById: adminUserId,
        deviceId,
        paymentMethod: "BALANCE",
        ticketCount: 1,
        totalAmount: ferryPedFarePesos,
      },
      select: { id: true },
    });
    createdSaleIds.push(sale.id);

    const boarding = await db.boarding.create({
      data: {
        departureId: dep.id,
        saleId: sale.id,
        passengerId,
        seatNumber: 1,
        fareId: ferryPedFareId,
        fareCategory: "PEDESTRIAN",
        amountCharged: ferryPedFarePesos,
        status: "BOARDED",
      },
      select: { id: true },
    });

    const store = new PrismaBoardingStore(db);
    const cancelMyTickets = createCancelMyTickets({ store });
    const cancelBoarding = createCancelBoarding({ store });
    const ticketOfficeQueries = createPrismaTicketOfficeQueries(db);

    await expect(cancelMyTickets({ saleId: sale.id, count: 1 }, passengerId)).rejects.toMatchObject(
      {
        code: "FERRY_ONLY_WHILE_BOARDING",
      },
    );

    await expect(
      cancelBoarding(
        { boardingId: boarding.id, reason: "Cerró abordaje" },
        { adminId: adminUserId, dockId: originDockId, deviceId },
      ),
    ).rejects.toMatchObject({
      code: "FERRY_ONLY_WHILE_BOARDING",
    });

    const [allCancellable, ferryCancellable] = await Promise.all([
      ticketOfficeQueries.listCancellableBoardings(originDockId),
      ticketOfficeQueries.listCancellableBoardings(originDockId, "FERRY"),
    ]);
    expect(allCancellable.some((b) => b.id === boarding.id)).toBe(false);
    expect(ferryCancellable.some((b) => b.id === boarding.id)).toBe(false);

    const [boardingAfter, depAfter] = await Promise.all([
      db.boarding.findUniqueOrThrow({ where: { id: boarding.id } }),
      db.departure.findUniqueOrThrow({ where: { id: dep.id } }),
    ]);
    expect(boardingAfter.status).toBe("BOARDED");
    expect(depAfter.occupiedSeats).toBe(1);
  });
});
