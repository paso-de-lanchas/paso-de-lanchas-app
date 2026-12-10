/**
 * Pruebas de integración contra PostgreSQL de pruebas (puerto 5435) para volver a pasar
 * el QR en transbordador con otro vehículo (Tarea 36):
 * 1. Pasajero con 2 vehículos (auto y moto) aborda un transbordador BOARDING con el auto y luego
 *    con la moto → 2 ventas, 2 boletos activos (el segundo con passenger_id nulo y vehicle_id de
 *    la moto), saldo descontado por ambas tarifas, occupied_seats = 2, CAR +1 y SMALL +1.
 * 2. Escanear otra vez con el auto → VEHICLE_ALREADY_BOARDED y nada cambia (saldo, ocupación).
 * 3. El índice parcial boardings_one_active_per_vehicle impide insertar directo dos boletos
 *    BOARDED con el mismo vehículo en la misma salida.
 * 4. Otro transbordador mientras el primero va en camino (IN_TRANSIT): el pasajero aborda el
 *    segundo en el mismo muelle sin error y ambos boletos quedan BOARDED.
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createBoardWithQr } from "@/application/boarding/board-with-qr";
import type { QrScanVerifier } from "@/application/boarding/ports";
import { BoardingError } from "@/domain/boarding/boarding";
import { Money } from "@/domain/shared/money";
import { Prisma, PrismaClient } from "@/generated/prisma/client";
import { prismaAuditLogger } from "@/infrastructure/audit/prisma-audit-logger";
import { cryptoTicketCodeGenerator } from "@/infrastructure/boarding/crypto-ticket-code-generator";
import { PrismaBoardingStore } from "@/infrastructure/boarding/prisma-boarding-store";

const url = process.env.DATABASE_URL_TEST;
const prisma = url ? new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) }) : null;

describe.skipIf(!prisma)(
  "transbordador: volver a pasar el QR con otro vehículo (integración PostgreSQL)",
  () => {
    const db = prisma!;
    const createdVesselIds: string[] = [];
    const createdDepartureIds: string[] = [];
    const createdSaleIds: string[] = [];
    const createdVehicleIds: string[] = [];
    const createdCredentialIds: string[] = [];
    const createdUserIds: string[] = [];

    let originDockId: string;
    let destDockId: string;
    let adminUserId: string;
    let passengerId: string;
    let deviceId: string;
    let credentialId: string;
    let carVehicleTypeId: number;
    let motoVehicleTypeId: number;
    let carVehicleId: string;
    let motoVehicleId: string;
    let carFareId: string;
    let carFareCents: number;
    let motoFareCents: number;
    let seq = 0;
    let qrStep = 1000;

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
      return { id: created.id, amount: created.amount.toString() };
    }

    async function createFerryVessel(capacity = 40) {
      seq += 1;
      const vessel = await db.vessel.create({
        data: {
          code: `FV${seq}${shortTail}`.slice(0, 10),
          name: `Transbordador Veh ${seq}`,
          kind: "FERRY",
          registration: `MAT-FV-${seq}-${suffix}`.slice(0, 30),
          passengerCapacity: capacity,
          status: "ACTIVE",
        },
        select: { id: true },
      });
      createdVesselIds.push(vessel.id);
      return vessel;
    }

    async function createBoardingFerryDeparture() {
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
          occupiedSeats: 0,
          arrivalConfirmedAt: now,
          boardingStartedAt: now,
          vehicleCapacity: {
            create: [
              { space: "CAR", capacity: 15, occupied: 0 },
              { space: "SMALL", capacity: 10, occupied: 0 },
            ],
          },
        },
        select: { id: true },
      });
      createdDepartureIds.push(dep.id);
      return dep;
    }

    function makeBoardWithQr(step: number, vehicleId?: string) {
      const verifier: QrScanVerifier = {
        verify: async () => ({
          valid: true,
          userId: passengerId,
          credentialId,
          timeStep: step,
          ...(vehicleId ? { vehicleId } : {}),
        }),
      };
      return createBoardWithQr({
        verifier,
        store: new PrismaBoardingStore(db),
        auditLogger: prismaAuditLogger(db),
        ticketCodes: cryptoTicketCodeGenerator,
      });
    }

    beforeAll(async () => {
      const [originDock, destDock] = await Promise.all([
        db.dock.create({
          data: {
            code: `VO${shortTail}`.slice(0, 10),
            name: "Muelle Veh Origen",
            latitude: "18.145843",
            longitude: "-94.410690",
          },
          select: { id: true },
        }),
        db.dock.create({
          data: {
            code: `VD${shortTail}`.slice(0, 10),
            name: "Muelle Veh Destino",
            latitude: "18.149288",
            longitude: "-94.406965",
          },
          select: { id: true },
        }),
      ]);
      originDockId = originDock.id;
      destDockId = destDock.id;

      const [admin, passenger] = await Promise.all([
        db.user.create({
          data: {
            email: `admin-ferry-veh-${suffix}@pasolanchas.test`,
            fullName: "Admin Ferry Veh",
            passwordHash: "x",
            role: "ADMIN",
            status: "ACTIVE",
            dockId: originDockId,
          },
          select: { id: true },
        }),
        db.user.create({
          data: {
            email: `pasajero-ferry-veh-${suffix}@pasolanchas.test`,
            fullName: "Pasajero Ferry Veh",
            passwordHash: "x",
            role: "PASSENGER",
            status: "ACTIVE",
            wallet: { create: { balance: "500.00" } },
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
          name: "Equipo Ferry Veh",
          deviceTokenHash: `hash-ferry-veh-${suffix}`,
          status: "APPROVED",
          requestedById: adminUserId,
          approvedById: adminUserId,
          approvedAt: new Date(),
        },
        select: { id: true },
      });
      deviceId = device.id;

      const cred = await db.qrCredential.create({
        data: {
          userId: passengerId,
          totpSecretEnc: Buffer.from("fake-encrypted-secret"),
        },
        select: { id: true },
      });
      credentialId = cred.id;
      createdCredentialIds.push(credentialId);

      const carType =
        (await db.vehicleType.findFirst({
          where: { space: "CAR", active: true },
          select: { id: true },
        })) ??
        (await db.vehicleType.create({
          data: { name: `AutoVeh-${shortTail}`.slice(0, 40), space: "CAR", active: true },
          select: { id: true },
        }));
      const motoType =
        (await db.vehicleType.findFirst({
          where: { space: "SMALL", active: true },
          select: { id: true },
        })) ??
        (await db.vehicleType.create({
          data: { name: `MotoVeh-${shortTail}`.slice(0, 40), space: "SMALL", active: true },
          select: { id: true },
        }));
      carVehicleTypeId = carType.id;
      motoVehicleTypeId = motoType.id;

      const [car, moto] = await Promise.all([
        db.vehicle.create({
          data: {
            ownerId: passengerId,
            vehicleTypeId: carVehicleTypeId,
            brand: "Nissan",
            model: "Versa",
            color: "Blanco",
            plate: `CA${shortTail}`.slice(0, 10),
          },
          select: { id: true },
        }),
        db.vehicle.create({
          data: {
            ownerId: passengerId,
            vehicleTypeId: motoVehicleTypeId,
            brand: "Honda",
            model: "Cargo",
            color: "Rojo",
            plate: `MO${shortTail}`.slice(0, 10),
          },
          select: { id: true },
        }),
      ]);
      carVehicleId = car.id;
      motoVehicleId = moto.id;
      createdVehicleIds.push(carVehicleId, motoVehicleId);

      const [, carFare, motoFare] = await Promise.all([
        ensureFerryFare("PEDESTRIAN", null, "2.00"),
        ensureFerryFare("VEHICLE", carVehicleTypeId, "60.00"),
        ensureFerryFare("VEHICLE", motoVehicleTypeId, "25.00"),
      ]);
      carFareId = carFare.id;
      carFareCents = Money.fromPesos(carFare.amount).cents;
      motoFareCents = Money.fromPesos(motoFare.amount).cents;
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
        await db.walletTransaction.deleteMany({
          where: { wallet: { userId: { in: createdUserIds } } },
        });
        await db.wallet.deleteMany({ where: { userId: { in: createdUserIds } } });
      }
      if (createdCredentialIds.length > 0) {
        await db.qrCredential.deleteMany({ where: { id: { in: createdCredentialIds } } });
      }
      if (createdVehicleIds.length > 0) {
        await db.vehicle.deleteMany({ where: { id: { in: createdVehicleIds } } });
      }
      if (createdDepartureIds.length > 0) {
        await db.departure.deleteMany({ where: { id: { in: createdDepartureIds } } });
      }
      if (createdVesselIds.length > 0) {
        await db.vessel.deleteMany({ where: { id: { in: createdVesselIds } } });
      }
      // No borramos usuarios, computadoras, muelles ni tarifas: la bitácora es de solo
      // inserción y otras pruebas en paralelo usan las tarifas vigentes.
      await db.$disconnect();
    });

    it("aborda con auto y luego con moto en el mismo transbordador; repetir el auto falla con VEHICLE_ALREADY_BOARDED sin cobrar", async () => {
      const dep = await createBoardingFerryDeparture();
      const actor = { adminId: adminUserId, dockId: originDockId, deviceId };
      const walletBefore = await db.wallet.findUniqueOrThrow({ where: { userId: passengerId } });
      const initialBalanceCents = Money.fromPesos(walletBefore.balance).cents;

      // 1) Aborda con el auto.
      qrStep += 1;
      const first = await makeBoardWithQr(qrStep, carVehicleId)(
        { qr: "PL1.fake.111111", vesselKind: "FERRY", mode: "VEHICLE", ticketCount: 1 },
        actor,
      );
      createdSaleIds.push(first.saleId);
      expect(first.extraVehicle).toBe(false);
      expect(first.amountCents).toBe(carFareCents);

      // 2) Vuelve a pasar el QR con la moto.
      qrStep += 1;
      const second = await makeBoardWithQr(qrStep, motoVehicleId)(
        { qr: "PL1.fake.222222", vesselKind: "FERRY", mode: "VEHICLE", ticketCount: 1 },
        actor,
      );
      createdSaleIds.push(second.saleId);
      expect(second.extraVehicle).toBe(true);
      expect(second.amountCents).toBe(motoFareCents);
      expect(second.companionTickets).toHaveLength(1);

      const [boardings, depAfter, carSpace, smallSpace, walletAfterTwo] = await Promise.all([
        db.boarding.findMany({
          where: { departureId: dep.id, status: "BOARDED" },
          orderBy: { seatNumber: "asc" },
        }),
        db.departure.findUniqueOrThrow({ where: { id: dep.id } }),
        db.departureVehicleSpaceCapacity.findUniqueOrThrow({
          where: { departureId_space: { departureId: dep.id, space: "CAR" } },
        }),
        db.departureVehicleSpaceCapacity.findUniqueOrThrow({
          where: { departureId_space: { departureId: dep.id, space: "SMALL" } },
        }),
        db.wallet.findUniqueOrThrow({ where: { userId: passengerId } }),
      ]);

      expect(boardings).toHaveLength(2);
      expect(boardings[0]).toMatchObject({
        passengerId,
        vehicleId: carVehicleId,
        seatNumber: 1,
      });
      expect(boardings[1]).toMatchObject({
        passengerId: null,
        vehicleId: motoVehicleId,
        seatNumber: 2,
      });
      expect(depAfter.occupiedSeats).toBe(2);
      expect(carSpace.occupied).toBe(1);
      expect(smallSpace.occupied).toBe(1);
      const balanceAfterTwoCents = initialBalanceCents - carFareCents - motoFareCents;
      expect(Money.fromPesos(walletAfterTwo.balance).cents).toBe(balanceAfterTwoCents);

      // 3) Escanear otra vez con el auto → VEHICLE_ALREADY_BOARDED sin cambiar saldo ni ocupación.
      qrStep += 1;
      let err: unknown;
      try {
        await makeBoardWithQr(qrStep, carVehicleId)(
          { qr: "PL1.fake.333333", vesselKind: "FERRY", mode: "VEHICLE", ticketCount: 1 },
          actor,
        );
      } catch (caught) {
        err = caught;
      }
      expect(err).toBeInstanceOf(BoardingError);
      expect((err as BoardingError).code).toBe("VEHICLE_ALREADY_BOARDED");

      const [walletAfterRetry, depAfterRetry, carSpaceAfterRetry] = await Promise.all([
        db.wallet.findUniqueOrThrow({ where: { userId: passengerId } }),
        db.departure.findUniqueOrThrow({ where: { id: dep.id } }),
        db.departureVehicleSpaceCapacity.findUniqueOrThrow({
          where: { departureId_space: { departureId: dep.id, space: "CAR" } },
        }),
      ]);
      expect(Money.fromPesos(walletAfterRetry.balance).cents).toBe(balanceAfterTwoCents);
      expect(depAfterRetry.occupiedSeats).toBe(2);
      expect(carSpaceAfterRetry.occupied).toBe(1);

      // 4) El índice parcial boardings_one_active_per_vehicle impide insertar directo el mismo vehículo.
      const directSale = await db.sale.create({
        data: {
          channel: "QR_BALANCE",
          passengerId,
          registeredById: adminUserId,
          deviceId,
          paymentMethod: "BALANCE",
          ticketCount: 1,
          totalAmount: Money.fromCents(carFareCents).toDecimalString(),
        },
        select: { id: true },
      });
      createdSaleIds.push(directSale.id);

      let uniqueErr: unknown;
      try {
        await db.boarding.create({
          data: {
            departureId: dep.id,
            saleId: directSale.id,
            passengerId: null,
            vehicleId: carVehicleId,
            seatNumber: 3,
            fareId: carFareId,
            fareCategory: "VEHICLE",
            amountCharged: Money.fromCents(carFareCents).toDecimalString(),
            status: "BOARDED",
          },
        });
      } catch (caught) {
        uniqueErr = caught;
      }
      expect(uniqueErr).toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
      expect((uniqueErr as Prisma.PrismaClientKnownRequestError).code).toBe("P2002");

      await db.departure.update({
        where: { id: dep.id },
        data: { status: "FINISHED", arrivedAt: new Date() },
      });
    });

    it("permite abordar un segundo transbordador en el mismo muelle mientras el primero va IN_TRANSIT", async () => {
      const dep1 = await createBoardingFerryDeparture();
      const actor = { adminId: adminUserId, dockId: originDockId, deviceId };

      qrStep += 1;
      const first = await makeBoardWithQr(qrStep, carVehicleId)(
        { qr: "PL1.fake.444444", vesselKind: "FERRY", mode: "VEHICLE", ticketCount: 1 },
        actor,
      );
      createdSaleIds.push(first.saleId);

      // La salida 1 zarpa (IN_TRANSIT) y se abre un segundo transbordador en el mismo muelle.
      await db.departure.update({
        where: { id: dep1.id },
        data: { status: "IN_TRANSIT", departedAt: new Date() },
      });
      const dep2 = await createBoardingFerryDeparture();

      qrStep += 1;
      const second = await makeBoardWithQr(qrStep, motoVehicleId)(
        { qr: "PL1.fake.555555", vesselKind: "FERRY", mode: "VEHICLE", ticketCount: 1 },
        actor,
      );
      createdSaleIds.push(second.saleId);
      expect(second.extraVehicle).toBe(false);

      const [b1, b2] = await Promise.all([
        db.boarding.findUniqueOrThrow({ where: { id: first.boardingId } }),
        db.boarding.findUniqueOrThrow({ where: { id: second.boardingId } }),
      ]);
      expect(b1.status).toBe("BOARDED");
      expect(b2.status).toBe("BOARDED");
      expect(b1.departureId).toBe(dep1.id);
      expect(b2.departureId).toBe(dep2.id);

      await db.departure.updateMany({
        where: { id: { in: [dep1.id, dep2.id] } },
        data: { status: "FINISHED", arrivedAt: new Date() },
      });
    });
  },
);
