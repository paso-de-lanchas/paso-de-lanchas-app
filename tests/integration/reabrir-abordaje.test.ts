/**
 * Prueba de integración contra la base de pruebas (puerto 5435) para reabrir abordaje:
 * (a) sin otra salida abordando,
 * (b) con otra salida abordando vacía → regresa a QUEUED posición 1 y recorre el resto,
 * (c) con otra salida abordando con pasajeros → rechazo NEXT_BOARDING_HAS_PASSENGERS sin cambios,
 * (d) con salida llena → rechazo DEPARTURE_FULL sin cambios.
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createReopenBoarding } from "@/application/departures/reopen-boarding";
import { DomainError } from "@/domain/shared/domain-error";
import { PrismaClient } from "@/generated/prisma/client";
import { PrismaDepartureRepository } from "@/infrastructure/departures/prisma-departure-repository";

const url = process.env.DATABASE_URL_TEST;
const prisma = url ? new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) }) : null;

describe.skipIf(!prisma)("reabrir abordaje (integración PostgreSQL)", () => {
  const db = prisma!;
  const createdDockIds: string[] = [];
  const createdVesselIds: string[] = [];
  const createdDepartureIds: string[] = [];
  const createdSaleIds: string[] = [];
  const createdFareIds: string[] = [];
  const createdDeviceIds: string[] = [];

  let originDockId: string;
  let destDockId: string;
  let adminUserId: string;
  let deviceId: string;
  let fareId: string;
  let vesselSeq = 0;
  const suffix = `${Date.now()}-${process.pid}`;
  const shortTail = `${String(Date.now()).slice(-4)}${String(process.pid).slice(-2)}`;

  async function createVessel(name: string, capacity = 20) {
    vesselSeq += 1;
    const code = `R${vesselSeq}${shortTail}`.slice(0, 10);
    const vessel = await db.vessel.create({
      data: {
        code,
        name,
        kind: "BOAT",
        registration: `MAT-RB-${vesselSeq}-${suffix}`.slice(0, 30),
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
          code: `RO${shortTail}`.slice(0, 10),
          name: "Muelle Reabrir Origen",
          latitude: "18.145843",
          longitude: "-94.410690",
        },
        select: { id: true },
      }),
      db.dock.create({
        data: {
          code: `RD${shortTail}`.slice(0, 10),
          name: "Muelle Reabrir Destino",
          latitude: "18.149288",
          longitude: "-94.406965",
        },
        select: { id: true },
      }),
    ]);
    originDockId = originDock.id;
    destDockId = destDock.id;
    createdDockIds.push(originDockId, destDockId);

    const admin = await db.user.create({
      data: {
        email: `admin-reabrir-${suffix}@pasolanchas.test`,
        fullName: "Admin Reabrir Prueba",
        passwordHash: "x",
        role: "ADMIN",
        status: "ACTIVE",
        dockId: originDockId,
      },
      select: { id: true },
    });
    adminUserId = admin.id;

    const device = await db.authorizedDevice.create({
      data: {
        dockId: originDockId,
        name: "Equipo Prueba Reabrir",
        deviceTokenHash: `hash-reabrir-${suffix}`,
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
    const currentFare = await db.fare.findFirst({
      where: {
        vesselKind: "BOAT",
        category: "GENERAL",
        vehicleTypeId: null,
        validFrom: { lte: now },
        OR: [{ validTo: null }, { validTo: { gt: now } }],
      },
      select: { id: true },
    });
    if (currentFare) {
      fareId = currentFare.id;
    } else {
      const fare = await db.fare.create({
        data: {
          vesselKind: "BOAT",
          category: "GENERAL",
          amount: "20.00",
          validFrom: new Date(now.getTime() - 60_000),
          createdById: adminUserId,
        },
        select: { id: true },
      });
      fareId = fare.id;
      createdFareIds.push(fareId);
    }
  });

  afterAll(async () => {
    if (createdDepartureIds.length > 0) {
      await db.boarding.deleteMany({
        where: { departureId: { in: createdDepartureIds } },
      });
    }
    if (createdSaleIds.length > 0) {
      await db.sale.deleteMany({ where: { id: { in: createdSaleIds } } });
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
    if (createdDockIds.length > 0) {
      await db.dock.deleteMany({ where: { id: { in: createdDockIds } } });
    }
    await db.$disconnect();
  });

  it("(a) reabre abordaje sin otra salida abordando y limpia solicitud de salida", async () => {
    const vessel = await createVessel("Lancha A", 20);
    const startedAt = new Date("2026-12-09T14:00:00.000Z");
    const closedAt = new Date("2026-12-09T14:15:00.000Z");
    const reopenedAt = new Date("2026-12-09T14:20:00.000Z");

    const dep = await db.departure.create({
      data: {
        vesselId: vessel.id,
        vesselKind: "BOAT",
        originDockId,
        destinationDockId: destDockId,
        status: "BOARDING_CLOSED",
        queuePosition: null,
        passengerCapacity: 20,
        occupiedSeats: 5,
        arrivalConfirmedAt: startedAt,
        arrivalConfirmedById: adminUserId,
        boardingStartedAt: startedAt,
        boardingClosedAt: closedAt,
        startRequestedAt: closedAt,
        startRequestedById: adminUserId,
      },
    });
    createdDepartureIds.push(dep.id);

    const repo = new PrismaDepartureRepository(db);
    const reopen = createReopenBoarding(repo, { now: () => reopenedAt });

    const result = await reopen({
      departureId: dep.id,
      actorUserId: adminUserId,
      actorDockId: originDockId,
    });

    expect(result.reopened.status).toBe("BOARDING");
    expect(result.reopened.boardingClosedAt).toBeNull();
    expect(result.reopened.queuePosition).toBeNull();
    expect(result.reopened.startRequestedAt).toBeNull();
    expect(result.reopened.startRequestedById).toBeNull();
    expect(result.reopened.boardingStartedAt).toEqual(startedAt);
    expect(result.demoted).toBeNull();
    expect(result.demotedVesselCode).toBeNull();

    const audit = await db.auditLog.findFirst({
      where: { action: "DEPARTURE_BOARDING_REOPENED", entityId: dep.id },
    });
    expect(audit).not.toBeNull();

    // Limpia el estado BOARDING para las siguientes pruebas en el mismo muelle.
    await db.departure.update({ where: { id: dep.id }, data: { status: "CANCELLED" } });
  });

  it("(b) reabre degradando otra salida vacía a posición 1 y recorre las demás en fila", async () => {
    const vesselClosed = await createVessel("Lancha Cerrada", 20);
    const vesselEmptyBoarding = await createVessel("Lancha Vacía", 20);
    const vesselQ1 = await createVessel("Lancha Fila 1", 20);
    const vesselQ2 = await createVessel("Lancha Fila 2", 20);

    const t0 = new Date("2026-12-09T15:00:00.000Z");
    const tReopen = new Date("2026-12-09T15:10:00.000Z");

    const [depClosed, depEmpty, depQ1, depQ2] = await Promise.all([
      db.departure.create({
        data: {
          vesselId: vesselClosed.id,
          vesselKind: "BOAT",
          originDockId,
          destinationDockId: destDockId,
          status: "BOARDING_CLOSED",
          passengerCapacity: 20,
          occupiedSeats: 4,
          arrivalConfirmedAt: t0,
          arrivalConfirmedById: adminUserId,
          boardingStartedAt: t0,
          boardingClosedAt: t0,
        },
      }),
      db.departure.create({
        data: {
          vesselId: vesselEmptyBoarding.id,
          vesselKind: "BOAT",
          originDockId,
          destinationDockId: destDockId,
          status: "BOARDING",
          passengerCapacity: 20,
          occupiedSeats: 0,
          arrivalConfirmedAt: t0,
          arrivalConfirmedById: adminUserId,
          boardingStartedAt: t0,
          startRequestedAt: t0,
          startRequestedById: adminUserId,
        },
      }),
      db.departure.create({
        data: {
          vesselId: vesselQ1.id,
          vesselKind: "BOAT",
          originDockId,
          destinationDockId: destDockId,
          status: "QUEUED",
          queuePosition: 1,
          passengerCapacity: 20,
          arrivalConfirmedAt: t0,
          arrivalConfirmedById: adminUserId,
        },
      }),
      db.departure.create({
        data: {
          vesselId: vesselQ2.id,
          vesselKind: "BOAT",
          originDockId,
          destinationDockId: destDockId,
          status: "QUEUED",
          queuePosition: 2,
          passengerCapacity: 20,
          arrivalConfirmedAt: t0,
          arrivalConfirmedById: adminUserId,
        },
      }),
    ]);
    createdDepartureIds.push(depClosed.id, depEmpty.id, depQ1.id, depQ2.id);

    const repo = new PrismaDepartureRepository(db);
    const reopen = createReopenBoarding(repo, { now: () => tReopen });

    const result = await reopen({
      departureId: depClosed.id,
      actorUserId: adminUserId,
      actorDockId: originDockId,
    });

    expect(result.reopened.status).toBe("BOARDING");
    expect(result.demoted?.id).toBe(depEmpty.id);
    expect(result.demoted?.status).toBe("QUEUED");
    expect(result.demoted?.queuePosition).toBe(1);
    expect(result.demoted?.boardingStartedAt).toBeNull();
    expect(result.demoted?.arrivalConfirmedAt).toEqual(t0);
    expect(result.demoted?.startRequestedAt).toBeNull();
    expect(result.demoted?.startRequestedById).toBeNull();
    expect(result.demotedVesselCode).toBe(vesselEmptyBoarding.code);

    const [q1After, q2After] = await Promise.all([
      db.departure.findUniqueOrThrow({ where: { id: depQ1.id } }),
      db.departure.findUniqueOrThrow({ where: { id: depQ2.id } }),
    ]);
    expect(q1After.queuePosition).toBe(2);
    expect(q2After.queuePosition).toBe(3);

    const returnAudit = await db.auditLog.findFirst({
      where: { action: "DEPARTURE_BOARDING_RETURNED_TO_QUEUE", entityId: depEmpty.id },
    });
    expect(returnAudit).not.toBeNull();

    // Limpia estados activos para los casos siguientes.
    await db.departure.updateMany({
      where: { id: { in: [depClosed.id, depEmpty.id, depQ1.id, depQ2.id] } },
      data: { status: "CANCELLED", queuePosition: null },
    });
  });

  it("(c) rechaza con NEXT_BOARDING_HAS_PASSENGERS si la otra salida abordando tiene pasajeros y nada cambia", async () => {
    const vesselClosed = await createVessel("Lancha Cerrada C", 20);
    const vesselWithPax = await createVessel("Lancha Con Pasajero", 20);
    const t0 = new Date("2026-12-09T16:00:00.000Z");

    const [depClosed, depWithPax] = await Promise.all([
      db.departure.create({
        data: {
          vesselId: vesselClosed.id,
          vesselKind: "BOAT",
          originDockId,
          destinationDockId: destDockId,
          status: "BOARDING_CLOSED",
          passengerCapacity: 20,
          occupiedSeats: 3,
          arrivalConfirmedAt: t0,
          arrivalConfirmedById: adminUserId,
          boardingStartedAt: t0,
          boardingClosedAt: t0,
        },
      }),
      db.departure.create({
        data: {
          vesselId: vesselWithPax.id,
          vesselKind: "BOAT",
          originDockId,
          destinationDockId: destDockId,
          status: "BOARDING",
          passengerCapacity: 20,
          occupiedSeats: 1,
          arrivalConfirmedAt: t0,
          arrivalConfirmedById: adminUserId,
          boardingStartedAt: t0,
        },
      }),
    ]);
    createdDepartureIds.push(depClosed.id, depWithPax.id);

    const sale = await db.sale.create({
      data: {
        channel: "TICKET_OFFICE",
        registeredById: adminUserId,
        deviceId,
        paymentMethod: "CASH",
        ticketCount: 1,
        totalAmount: "20.00",
      },
      select: { id: true },
    });
    createdSaleIds.push(sale.id);

    await db.boarding.create({
      data: {
        departureId: depWithPax.id,
        saleId: sale.id,
        seatNumber: 1,
        fareId,
        fareCategory: "GENERAL",
        amountCharged: "20.00",
        status: "BOARDED",
      },
    });

    const repo = new PrismaDepartureRepository(db);
    const reopen = createReopenBoarding(repo, { now: () => t0 });

    try {
      await reopen({
        departureId: depClosed.id,
        actorUserId: adminUserId,
        actorDockId: originDockId,
      });
      expect.unreachable("Debió rechazar con NEXT_BOARDING_HAS_PASSENGERS");
    } catch (err) {
      expect(err).toBeInstanceOf(DomainError);
      expect((err as DomainError).code).toBe("NEXT_BOARDING_HAS_PASSENGERS");
      expect((err as DomainError).message).toContain(vesselWithPax.name);
      expect((err as DomainError).message).toContain("1 pasajero");
    }

    const [closedAfter, paxAfter] = await Promise.all([
      db.departure.findUniqueOrThrow({ where: { id: depClosed.id } }),
      db.departure.findUniqueOrThrow({ where: { id: depWithPax.id } }),
    ]);
    expect(closedAfter.status).toBe("BOARDING_CLOSED");
    expect(paxAfter.status).toBe("BOARDING");

    await db.departure.updateMany({
      where: { id: { in: [depClosed.id, depWithPax.id] } },
      data: { status: "CANCELLED", queuePosition: null },
    });
  });

  it("(d) rechaza con DEPARTURE_FULL si la salida está llena y nada cambia", async () => {
    const vesselFull = await createVessel("Lancha Llena", 10);
    const t0 = new Date("2026-12-09T17:00:00.000Z");

    const depFull = await db.departure.create({
      data: {
        vesselId: vesselFull.id,
        vesselKind: "BOAT",
        originDockId,
        destinationDockId: destDockId,
        status: "BOARDING_CLOSED",
        passengerCapacity: 10,
        occupiedSeats: 10,
        arrivalConfirmedAt: t0,
        arrivalConfirmedById: adminUserId,
        boardingStartedAt: t0,
        boardingClosedAt: t0,
      },
    });
    createdDepartureIds.push(depFull.id);

    const repo = new PrismaDepartureRepository(db);
    const reopen = createReopenBoarding(repo, { now: () => t0 });

    await expect(
      reopen({
        departureId: depFull.id,
        actorUserId: adminUserId,
        actorDockId: originDockId,
      }),
    ).rejects.toMatchObject({
      code: "DEPARTURE_FULL",
      message: "La embarcación ya está llena; no se puede reabrir el abordaje.",
    });

    const fullAfter = await db.departure.findUniqueOrThrow({ where: { id: depFull.id } });
    expect(fullAfter.status).toBe("BOARDING_CLOSED");
  });
});
