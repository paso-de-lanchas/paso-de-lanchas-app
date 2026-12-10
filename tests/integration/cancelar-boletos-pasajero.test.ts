/**
 * Pruebas de integración contra PostgreSQL de pruebas (puerto 5435) para:
 * - Cancelación de boletos por el pasajero desde la app (venta QR_BALANCE de 3 boletos con 1 de descuento):
 *   1. En BOARDING: cancelar 1 cancela el de descuento y reembolsa exactamente su precio.
 *   2. En BOARDING_CLOSED: libera lugares sin abonar al monedero.
 *   3. En IN_TRANSIT: se rechaza sin cambios.
 *   4. Venta ajena: SALE_NOT_FOUND sin revelar datos.
 *   5. Transbordador con abordaje cerrado: FERRY_ONLY_WHILE_BOARDING.
 * - Flujo completo «asiento libre»:
 *   pasajero cancela en BOARDING_CLOSED → chofer avisa asiento libre → admin confirma →
 *   la salida vuelve a BOARDING y la solicitud queda limpia.
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createCancelMyTickets } from "@/application/boarding/cancel-my-tickets";
import { createConfirmSeatRelease } from "@/application/departures/respond-seat-release";
import { createRequestSeatRelease } from "@/application/trips/request-seat-release";
import { DomainError } from "@/domain/shared/domain-error";
import { Money } from "@/domain/shared/money";
import { PrismaClient } from "@/generated/prisma/client";
import { PrismaBoardingStore } from "@/infrastructure/boarding/prisma-boarding-store";
import { PrismaDepartureRepository } from "@/infrastructure/departures/prisma-departure-repository";
import { PrismaTripRepository } from "@/infrastructure/trips/prisma-trip-repository";

const url = process.env.DATABASE_URL_TEST;
const prisma = url ? new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) }) : null;

describe.skipIf(!prisma)(
  "cancelar boletos pasajero y asiento libre (integración PostgreSQL)",
  () => {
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
    let otherPassengerId: string;
    let deviceId: string;
    let generalFareId: string;
    let generalFarePesos: string;
    let studentFareId: string;
    let studentFarePesos: string;
    let ferryPedFareId: string;
    let ferryPedFarePesos: string;
    let seq = 0;

    const suffix = `${Date.now()}-${process.pid}`;
    const shortTail = `${String(Date.now()).slice(-4)}${String(process.pid).slice(-2)}`;

    async function ensureFare(
      vesselKind: "BOAT" | "FERRY",
      category: "GENERAL" | "STUDENT" | "PEDESTRIAN",
      fallbackAmount: string,
    ): Promise<{ id: string; amount: string }> {
      const now = new Date();
      const existing = await db.fare.findFirst({
        where: {
          vesselKind,
          category,
          vehicleTypeId: null,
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
          vesselKind,
          category,
          amount: fallbackAmount,
          validFrom: new Date(now.getTime() - 60_000),
          createdById: adminUserId,
        },
        select: { id: true, amount: true },
      });
      createdFareIds.push(created.id);
      return { id: created.id, amount: created.amount.toString() };
    }

    async function createVessel(kind: "BOAT" | "FERRY", capacity = 10) {
      seq += 1;
      const vessel = await db.vessel.create({
        data: {
          code: `C${seq}${shortTail}`.slice(0, 10),
          name: `Embarcación Cancel ${seq}`,
          kind,
          registration: `MAT-C-${seq}-${suffix}`.slice(0, 30),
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
            code: `CO${shortTail}`.slice(0, 10),
            name: "Muelle Cancel Origen",
            latitude: "18.145843",
            longitude: "-94.410690",
          },
          select: { id: true },
        }),
        db.dock.create({
          data: {
            code: `CD${shortTail}`.slice(0, 10),
            name: "Muelle Cancel Destino",
            latitude: "18.149288",
            longitude: "-94.406965",
          },
          select: { id: true },
        }),
      ]);
      originDockId = originDock.id;
      destDockId = destDock.id;
      createdDockIds.push(originDockId, destDockId);

      const [admin, driver, passenger, otherPassenger] = await Promise.all([
        db.user.create({
          data: {
            email: `admin-cancel-${suffix}@pasolanchas.test`,
            fullName: "Admin Cancel",
            passwordHash: "x",
            role: "ADMIN",
            status: "ACTIVE",
            dockId: originDockId,
          },
          select: { id: true },
        }),
        db.user.create({
          data: {
            email: `chofer-cancel-${suffix}@pasolanchas.test`,
            fullName: "Chofer Cancel",
            passwordHash: "x",
            role: "DRIVER",
            status: "ACTIVE",
          },
          select: { id: true },
        }),
        db.user.create({
          data: {
            email: `pasajero-cancel-${suffix}@pasolanchas.test`,
            fullName: "Pasajero Cancel",
            passwordHash: "x",
            role: "PASSENGER",
            status: "ACTIVE",
            wallet: { create: { balance: "100.00" } },
          },
          select: { id: true },
        }),
        db.user.create({
          data: {
            email: `otro-cancel-${suffix}@pasolanchas.test`,
            fullName: "Otro Pasajero",
            passwordHash: "x",
            role: "PASSENGER",
            status: "ACTIVE",
            wallet: { create: { balance: "50.00" } },
          },
          select: { id: true },
        }),
      ]);
      adminUserId = admin.id;
      driverUserId = driver.id;
      passengerId = passenger.id;
      otherPassengerId = otherPassenger.id;
      createdUserIds.push(adminUserId, driverUserId, passengerId, otherPassengerId);

      const device = await db.authorizedDevice.create({
        data: {
          dockId: originDockId,
          name: "Equipo Cancel Prueba",
          deviceTokenHash: `hash-cancel-${suffix}`,
          status: "APPROVED",
          requestedById: adminUserId,
          approvedById: adminUserId,
          approvedAt: new Date(),
        },
        select: { id: true },
      });
      deviceId = device.id;
      createdDeviceIds.push(deviceId);

      const [gen, stu, ped] = await Promise.all([
        ensureFare("BOAT", "GENERAL", "10.00"),
        ensureFare("BOAT", "STUDENT", "5.00"),
        ensureFare("FERRY", "PEDESTRIAN", "2.00"),
      ]);
      generalFareId = gen.id;
      generalFarePesos = gen.amount;
      studentFareId = stu.id;
      studentFarePesos = stu.amount;
      ferryPedFareId = ped.id;
      ferryPedFarePesos = ped.amount;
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

    it("venta de 3 boletos (1 descuento + 2 general): cancelar 1 cancela el de descuento y reembolsa su precio", async () => {
      const vessel = await createVessel("BOAT", 10);
      const now = new Date();
      const dep = await db.departure.create({
        data: {
          vesselId: vessel.id,
          vesselKind: "BOAT",
          originDockId,
          destinationDockId: destDockId,
          status: "BOARDING",
          passengerCapacity: 10,
          occupiedSeats: 3,
          arrivalConfirmedAt: now,
          boardingStartedAt: now,
        },
        select: { id: true },
      });
      createdDepartureIds.push(dep.id);

      const totalCents =
        Money.fromPesos(studentFarePesos).cents + 2 * Money.fromPesos(generalFarePesos).cents;
      const sale = await db.sale.create({
        data: {
          channel: "QR_BALANCE",
          passengerId,
          registeredById: adminUserId,
          deviceId,
          paymentMethod: "BALANCE",
          ticketCount: 3,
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
            seatNumber: 1,
            fareId: studentFareId,
            fareCategory: "STUDENT",
            amountCharged: studentFarePesos,
            status: "BOARDED",
          },
          {
            departureId: dep.id,
            saleId: sale.id,
            passengerId: null,
            seatNumber: 2,
            fareId: generalFareId,
            fareCategory: "GENERAL",
            amountCharged: generalFarePesos,
            status: "BOARDED",
          },
          {
            departureId: dep.id,
            saleId: sale.id,
            passengerId: null,
            seatNumber: 3,
            fareId: generalFareId,
            fareCategory: "GENERAL",
            amountCharged: generalFarePesos,
            status: "BOARDED",
          },
        ],
      });

      const walletBefore = await db.wallet.findUniqueOrThrow({ where: { userId: passengerId } });
      const cancel = createCancelMyTickets({ store: new PrismaBoardingStore(db) });

      // Venta ajena → SALE_NOT_FOUND
      await expect(cancel({ saleId: sale.id, count: 1 }, otherPassengerId)).rejects.toMatchObject({
        code: "SALE_NOT_FOUND",
      });

      const res = await cancel({ saleId: sale.id, count: 1 }, passengerId);
      const expectedRefundCents = Money.fromPesos(studentFarePesos).cents;
      expect(res).toMatchObject({
        cancelledCount: 1,
        refundCents: expectedRefundCents,
        seats: [1],
        remainingCount: 2,
      });

      const [walletAfter, depAfter, boardingsAfter] = await Promise.all([
        db.wallet.findUniqueOrThrow({ where: { userId: passengerId } }),
        db.departure.findUniqueOrThrow({ where: { id: dep.id } }),
        db.boarding.findMany({ where: { saleId: sale.id }, orderBy: { seatNumber: "asc" } }),
      ]);
      expect(Money.fromPesos(walletAfter.balance).cents).toBe(
        Money.fromPesos(walletBefore.balance).cents + expectedRefundCents,
      );
      expect(depAfter.occupiedSeats).toBe(2);
      expect(boardingsAfter.map((b) => b.status)).toEqual(["CANCELLED", "BOARDED", "BOARDED"]);

      // Limpiar salida BOARDING para no bloquear otros tests en este muelle.
      await db.departure.update({
        where: { id: dep.id },
        data: { status: "FINISHED", arrivedAt: new Date() },
      });
    });

    it("en BOARDING_CLOSED cancela sin reembolso; luego chofer avisa asiento libre y admin confirma reabriendo abordaje", async () => {
      const vessel = await createVessel("BOAT", 5);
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
          status: "BOARDING_CLOSED",
          passengerCapacity: 5,
          occupiedSeats: 5,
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
          totalAmount: generalFarePesos,
        },
        select: { id: true },
      });
      createdSaleIds.push(sale.id);

      await db.boarding.create({
        data: {
          departureId: dep.id,
          saleId: sale.id,
          passengerId,
          seatNumber: 5,
          fareId: generalFareId,
          fareCategory: "GENERAL",
          amountCharged: generalFarePesos,
          status: "BOARDED",
        },
      });

      const walletBefore = await db.wallet.findUniqueOrThrow({ where: { userId: passengerId } });
      const cancel = createCancelMyTickets({ store: new PrismaBoardingStore(db) });

      // 1. Pasajero cancela en BOARDING_CLOSED → sin reembolso, libera 1 lugar (5 → 4).
      const cancelRes = await cancel({ saleId: sale.id, count: 1 }, passengerId);
      expect(cancelRes).toMatchObject({ cancelledCount: 1, refundCents: 0, remainingCount: 0 });

      const walletAfter = await db.wallet.findUniqueOrThrow({ where: { userId: passengerId } });
      expect(Money.fromPesos(walletAfter.balance).cents).toBe(
        Money.fromPesos(walletBefore.balance).cents,
      );

      // 2. Chofer avisa asiento libre.
      const requestSeatRelease = createRequestSeatRelease(new PrismaTripRepository(db), {
        now: () => new Date(),
      });
      const requested = await requestSeatRelease({ departureId: dep.id, driverId: driverUserId });
      expect(requested.seatReleaseRequestedAt).not.toBeNull();

      // 3. Admin confirma → la salida vuelve a BOARDING y la solicitud queda limpia.
      const confirmSeatRelease = createConfirmSeatRelease(new PrismaDepartureRepository(db), {
        now: () => new Date(),
      });
      const confirmed = await confirmSeatRelease({
        departureId: dep.id,
        actorUserId: adminUserId,
        actorDockId: originDockId,
      });
      expect(confirmed.reopened.status).toBe("BOARDING");
      expect(confirmed.reopened.seatReleaseRequestedAt).toBeNull();
      expect(confirmed.reopened.seatReleaseRequestedById).toBeNull();

      // Limpiar para no interferir.
      await db.departure.update({
        where: { id: dep.id },
        data: { status: "FINISHED", arrivedAt: new Date() },
      });
    });

    it("rechaza IN_TRANSIT y rechaza Transbordador con abordaje cerrado", async () => {
      const [boat, ferry] = await Promise.all([
        createVessel("BOAT", 10),
        createVessel("FERRY", 40),
      ]);
      const now = new Date();
      const [boatDep, ferryDep] = await Promise.all([
        db.departure.create({
          data: {
            vesselId: boat.id,
            vesselKind: "BOAT",
            originDockId,
            destinationDockId: destDockId,
            status: "IN_TRANSIT",
            passengerCapacity: 10,
            occupiedSeats: 1,
            arrivalConfirmedAt: now,
            departedAt: now,
          },
          select: { id: true },
        }),
        db.departure.create({
          data: {
            vesselId: ferry.id,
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
        }),
      ]);
      createdDepartureIds.push(boatDep.id, ferryDep.id);

      const [boatSale, ferrySale] = await Promise.all([
        db.sale.create({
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
        }),
        db.sale.create({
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
        }),
      ]);
      createdSaleIds.push(boatSale.id, ferrySale.id);

      await db.boarding.createMany({
        data: [
          {
            departureId: boatDep.id,
            saleId: boatSale.id,
            passengerId,
            seatNumber: 1,
            fareId: generalFareId,
            fareCategory: "GENERAL",
            amountCharged: generalFarePesos,
            status: "BOARDED",
          },
          {
            departureId: ferryDep.id,
            saleId: ferrySale.id,
            passengerId,
            seatNumber: 1,
            fareId: ferryPedFareId,
            fareCategory: "PEDESTRIAN",
            amountCharged: ferryPedFarePesos,
            status: "BOARDED",
          },
        ],
      });

      const cancel = createCancelMyTickets({ store: new PrismaBoardingStore(db) });

      await expect(cancel({ saleId: boatSale.id, count: 1 }, passengerId)).rejects.toMatchObject({
        code: "DEPARTURE_ALREADY_STARTED",
      });

      await expect(cancel({ saleId: ferrySale.id, count: 1 }, passengerId)).rejects.toBeInstanceOf(
        DomainError,
      );
      await expect(cancel({ saleId: ferrySale.id, count: 1 }, passengerId)).rejects.toMatchObject({
        code: "FERRY_ONLY_WHILE_BOARDING",
      });
    });
  },
);
