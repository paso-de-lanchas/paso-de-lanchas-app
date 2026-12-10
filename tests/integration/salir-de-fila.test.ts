/**
 * Pruebas de integración contra PostgreSQL de pruebas (puerto 5435) para la solicitud
 * de salir de la fila confirmada:
 * 1. Chofer en fila confirmada → bloqueado con QUEUE_EXIT_REQUIRED al soltar, cambiar embarcación
 *    o cambiar muelle → solicita salir → admin rechaza con motivo (visible en reader del chofer) →
 *    vuelve a solicitar → admin confirma → salida CANCELLED, fila renumerada, bitácora
 *    QUEUE_EXIT_CONFIRMED y chofer ya puede soltar la embarcación.
 * 2. Salida en fila confirmada con boleto apartado (ADR 0011) → admin confirma salida de la fila →
 *    el titular recibe el reembolso en su monedero y notificación.
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createDeclareDriverDock } from "@/application/departures/declare-driver-dock";
import {
  createConfirmQueueExit,
  createRejectQueueExit,
} from "@/application/departures/respond-queue-exit";
import { createReleaseVessel } from "@/application/trips/release-vessel";
import { createRequestQueueExit } from "@/application/trips/request-queue-exit";
import { createUseVessel } from "@/application/trips/use-vessel";
import { Money } from "@/domain/shared/money";
import { PrismaClient } from "@/generated/prisma/client";
import { PrismaDepartureRepository } from "@/infrastructure/departures/prisma-departure-repository";
import { PrismaDriverVesselUsageRepository } from "@/infrastructure/trips/prisma-driver-vessel-usage-repository";
import { PrismaDriverVesselsReader } from "@/infrastructure/trips/prisma-driver-vessels-reader";
import { PrismaTripRepository } from "@/infrastructure/trips/prisma-trip-repository";

const url = process.env.DATABASE_URL_TEST;
const prisma = url ? new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) }) : null;

describe.skipIf(!prisma)("salir de la fila con permiso del admin (integración PostgreSQL)", () => {
  const db = prisma!;
  const createdDockIds: string[] = [];
  const createdVesselIds: string[] = [];
  const createdDepartureIds: string[] = [];
  const createdSaleIds: string[] = [];
  const createdFareIds: string[] = [];
  const createdDeviceIds: string[] = [];
  const createdUserIds: string[] = [];

  let originDockId: string;
  let destDockId: string;
  let adminUserId: string;
  let driverUserId: string;
  let passengerId: string;
  let deviceId: string;
  let generalFareId: string;
  let generalFarePesos: string;
  let seq = 0;

  const suffix = `${Date.now()}-${process.pid}`;
  const shortTail = `${String(Date.now()).slice(-4)}${String(process.pid).slice(-2)}`;

  async function createVessel(capacity = 12) {
    seq += 1;
    const vessel = await db.vessel.create({
      data: {
        code: `Q${seq}${shortTail}`.slice(0, 10),
        name: `Lancha Fila ${seq}`,
        kind: "BOAT",
        registration: `MAT-QE-${seq}-${suffix}`.slice(0, 30),
        passengerCapacity: capacity,
        status: "ACTIVE",
      },
      select: { id: true, code: true, name: true, passengerCapacity: true },
    });
    createdVesselIds.push(vessel.id);
    return vessel;
  }

  beforeAll(async () => {
    const [originDock, destDock] = await Promise.all([
      db.dock.create({
        data: {
          code: `QO${shortTail}`.slice(0, 10),
          name: "Muelle Fila Origen",
          latitude: "18.145843",
          longitude: "-94.410690",
        },
        select: { id: true },
      }),
      db.dock.create({
        data: {
          code: `QD${shortTail}`.slice(0, 10),
          name: "Muelle Fila Destino",
          latitude: "18.149288",
          longitude: "-94.406965",
        },
        select: { id: true },
      }),
    ]);
    originDockId = originDock.id;
    destDockId = destDock.id;
    createdDockIds.push(originDockId, destDockId);

    const [admin, driver, passenger] = await Promise.all([
      db.user.create({
        data: {
          email: `admin-qexit-${suffix}@pasolanchas.test`,
          fullName: "Admin Fila",
          passwordHash: "x",
          role: "ADMIN",
          status: "ACTIVE",
          dockId: originDockId,
        },
        select: { id: true },
      }),
      db.user.create({
        data: {
          email: `chofer-qexit-${suffix}@pasolanchas.test`,
          fullName: "Chofer Fila",
          passwordHash: "x",
          role: "DRIVER",
          status: "ACTIVE",
        },
        select: { id: true },
      }),
      db.user.create({
        data: {
          email: `pasajero-qexit-${suffix}@pasolanchas.test`,
          fullName: "Pasajero Apartado",
          passwordHash: "x",
          role: "PASSENGER",
          status: "ACTIVE",
          wallet: { create: { balance: "80.00" } },
        },
        select: { id: true },
      }),
    ]);
    adminUserId = admin.id;
    driverUserId = driver.id;
    passengerId = passenger.id;
    createdUserIds.push(adminUserId, driverUserId, passengerId);

    const device = await db.authorizedDevice.create({
      data: {
        dockId: originDockId,
        name: "Equipo Fila Prueba",
        deviceTokenHash: `hash-qexit-${suffix}`,
        status: "APPROVED",
        requestedById: adminUserId,
        approvedById: adminUserId,
        approvedAt: new Date(),
      },
      select: { id: true },
    });
    deviceId = device.id;
    createdDeviceIds.push(deviceId);

    const now = new Date();
    const existingFare = await db.fare.findFirst({
      where: {
        vesselKind: "BOAT",
        category: "GENERAL",
        vehicleTypeId: null,
        validFrom: { lte: now },
        OR: [{ validTo: null }, { validTo: { gt: now } }],
      },
      select: { id: true, amount: true },
    });
    if (existingFare) {
      generalFareId = existingFare.id;
      generalFarePesos = existingFare.amount.toString();
    } else {
      const createdFare = await db.fare.create({
        data: {
          vesselKind: "BOAT",
          category: "GENERAL",
          amount: "10.00",
          validFrom: new Date(now.getTime() - 60_000),
          createdById: adminUserId,
        },
        select: { id: true, amount: true },
      });
      createdFareIds.push(createdFare.id);
      generalFareId = createdFare.id;
      generalFarePesos = createdFare.amount.toString();
    }
  });

  afterAll(async () => {
    if (createdDepartureIds.length > 0) {
      await db.boarding.deleteMany({ where: { departureId: { in: createdDepartureIds } } });
    }
    if (createdSaleIds.length > 0) {
      await db.walletTransaction.deleteMany({ where: { saleId: { in: createdSaleIds } } });
      await db.sale.deleteMany({ where: { id: { in: createdSaleIds } } });
    }
    if (createdUserIds.length > 0) {
      await db.notification.deleteMany({ where: { userId: { in: createdUserIds } } });
      await db.walletTransaction.deleteMany({
        where: { wallet: { userId: { in: createdUserIds } } },
      });
      await db.wallet.deleteMany({ where: { userId: { in: createdUserIds } } });
    }
    if (createdVesselIds.length > 0) {
      await db.vesselDriver.deleteMany({ where: { vesselId: { in: createdVesselIds } } });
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
    if (createdDeviceIds.length > 0) {
      await db.authorizedDevice.deleteMany({ where: { id: { in: createdDeviceIds } } });
    }
    // Los usuarios no se borran: la bitácora (solo inserción) los referencia.
    if (createdDockIds.length > 0) {
      await db.dock.deleteMany({ where: { id: { in: createdDockIds } } });
    }
    await db.$disconnect();
  });

  it("bloquea soltar/cambiar en fila confirmada, permite solicitar, rechazar, confirmar, renumerar y luego soltar", async () => {
    const vessel1 = await createVessel();
    const vessel2 = await createVessel();
    const vesselOther = await createVessel();
    const now = new Date();

    await db.vesselDriver.createMany({
      data: [
        { vesselId: vessel1.id, driverId: driverUserId, activeSince: now },
        { vesselId: vessel2.id, driverId: driverUserId, activeSince: null },
      ],
    });

    const dep1 = await db.departure.create({
      data: {
        vesselId: vessel1.id,
        vesselKind: "BOAT",
        driverId: driverUserId,
        originDockId,
        destinationDockId: destDockId,
        status: "QUEUED",
        queuePosition: 1,
        passengerCapacity: vessel1.passengerCapacity,
        arrivalConfirmedAt: now,
        arrivalConfirmedById: adminUserId,
      },
      select: { id: true },
    });
    const depBehind = await db.departure.create({
      data: {
        vesselId: vesselOther.id,
        vesselKind: "BOAT",
        originDockId,
        destinationDockId: destDockId,
        status: "QUEUED",
        queuePosition: 2,
        passengerCapacity: vesselOther.passengerCapacity,
        arrivalConfirmedAt: now,
        arrivalConfirmedById: adminUserId,
      },
      select: { id: true },
    });
    createdDepartureIds.push(dep1.id, depBehind.id);

    const clock = { now: () => new Date() };
    const usageRepo = new PrismaDriverVesselUsageRepository(db);
    const depRepo = new PrismaDepartureRepository(db);
    const tripRepo = new PrismaTripRepository(db);

    const releaseVessel = createReleaseVessel(usageRepo, clock);
    const takeVessel = createUseVessel(usageRepo, clock);
    const declareDock = createDeclareDriverDock(depRepo, clock);
    const requestQueueExit = createRequestQueueExit(tripRepo, clock);
    const rejectQueueExit = createRejectQueueExit(depRepo, clock);
    const confirmQueueExit = createConfirmQueueExit(depRepo, clock);

    // 1) Bloqueos en fila confirmada
    await expect(releaseVessel({ driverId: driverUserId })).rejects.toMatchObject({
      code: "QUEUE_EXIT_REQUIRED",
    });
    await expect(
      takeVessel({ driverId: driverUserId, vesselId: vessel2.id }),
    ).rejects.toMatchObject({ code: "QUEUE_EXIT_REQUIRED" });
    await expect(
      declareDock({ driverId: driverUserId, vesselId: vessel1.id, dockId: destDockId }),
    ).rejects.toMatchObject({ code: "QUEUE_EXIT_REQUIRED" });

    // 2) Chofer solicita salir y admin rechaza con motivo
    const requested = await requestQueueExit({ departureId: dep1.id, driverId: driverUserId });
    expect(requested.queueExitRequestedAt).not.toBeNull();

    await rejectQueueExit({
      departureId: dep1.id,
      reason: "Necesitamos cubrir el siguiente turno",
      actorUserId: adminUserId,
      actorDockId: originDockId,
    });

    const reader = new PrismaDriverVesselsReader(db);
    const driverVessels = await reader.listVesselsOfDriver(driverUserId);
    const myVessel = driverVessels.find((v) => v.vesselId === vessel1.id);
    expect(myVessel?.departure?.queueExitRequestedAt).toBeNull();
    expect(myVessel?.departure?.lastQueueExitRejectionReason).toBe(
      "Necesitamos cubrir el siguiente turno",
    );

    // 3) Vuelve a solicitar y admin confirma
    await requestQueueExit({ departureId: dep1.id, driverId: driverUserId });
    const confirmed = await confirmQueueExit({
      departureId: dep1.id,
      actorUserId: adminUserId,
      actorDockId: originDockId,
    });

    expect(confirmed.departure.status).toBe("CANCELLED");
    expect(confirmed.departure.cancelReason).toBe("El chofer salió de la fila");
    expect(confirmed.departure.queuePosition).toBeNull();
    expect(confirmed.departure.queueExitRequestedAt).toBeNull();

    // La lancha detrás subió a posición 1
    const behindAfter = await db.departure.findUniqueOrThrow({
      where: { id: depBehind.id },
      select: { queuePosition: true },
    });
    expect(behindAfter.queuePosition).toBe(1);

    // Bitácora QUEUE_EXIT_CONFIRMED registrada
    const audit = await db.auditLog.findFirst({
      where: { entity: "departures", entityId: dep1.id, action: "QUEUE_EXIT_CONFIRMED" },
    });
    expect(audit).not.toBeNull();

    // Ahora el chofer sí puede dejar de usar la embarcación
    const released = await releaseVessel({ driverId: driverUserId });
    expect(released.previousVesselId).toBe(vessel1.id);
    expect(released.vesselId).toBeNull();

    // Limpieza de la asignación para la siguiente prueba
    await db.vesselDriver.updateMany({
      where: { driverId: driverUserId, unassignedAt: null },
      data: { unassignedAt: new Date(), activeSince: null },
    });
  });

  it("al confirmar salida de la fila con un boleto apartado (ADR 0011), reembolsa al titular", async () => {
    const vessel = await createVessel();
    const now = new Date();

    await db.vesselDriver.create({
      data: { vesselId: vessel.id, driverId: driverUserId, activeSince: now },
    });

    const dep = await db.departure.create({
      data: {
        vesselId: vessel.id,
        vesselKind: "BOAT",
        driverId: driverUserId,
        originDockId,
        destinationDockId: destDockId,
        status: "QUEUED",
        queuePosition: 1,
        passengerCapacity: vessel.passengerCapacity,
        occupiedSeats: 1,
        arrivalConfirmedAt: now,
        arrivalConfirmedById: adminUserId,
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
        totalAmount: generalFarePesos,
      },
      select: { id: true },
    });
    createdSaleIds.push(sale.id);

    const boarding = await db.boarding.create({
      data: {
        departureId: dep.id,
        saleId: sale.id,
        passengerId: null, // acompañante apartado: el reembolso va al titular de la venta
        seatNumber: 1,
        fareId: generalFareId,
        fareCategory: "GENERAL",
        amountCharged: generalFarePesos,
        ticketCode: `AP${shortTail}`.slice(0, 12),
        status: "BOARDED",
      },
      select: { id: true },
    });

    const walletBefore = await db.wallet.findUniqueOrThrow({
      where: { userId: passengerId },
      select: { balance: true },
    });

    const clock = { now: () => new Date() };
    const tripRepo = new PrismaTripRepository(db);
    const depRepo = new PrismaDepartureRepository(db);

    await createRequestQueueExit(
      tripRepo,
      clock,
    )({
      departureId: dep.id,
      driverId: driverUserId,
    });

    const result = await createConfirmQueueExit(
      depRepo,
      clock,
    )({
      departureId: dep.id,
      actorUserId: adminUserId,
      actorDockId: originDockId,
    });

    expect(result.departure.status).toBe("CANCELLED");
    expect(result.cancelledBoardingsCount).toBe(1);
    expect(result.refundedBalanceCount).toBe(1);

    const boardingAfter = await db.boarding.findUniqueOrThrow({
      where: { id: boarding.id },
      select: { status: true },
    });
    expect(boardingAfter.status).toBe("CANCELLED");

    const walletAfter = await db.wallet.findUniqueOrThrow({
      where: { userId: passengerId },
      select: { balance: true },
    });
    const expectedBalance = Money.fromPesos(walletBefore.balance)
      .add(Money.fromPesos(generalFarePesos))
      .toDecimalString();
    expect(Money.fromPesos(walletAfter.balance).toDecimalString()).toBe(expectedBalance);

    const refundTxn = await db.walletTransaction.findFirst({
      where: { saleId: sale.id, type: "REFUND" },
    });
    expect(refundTxn).not.toBeNull();
  });
});
