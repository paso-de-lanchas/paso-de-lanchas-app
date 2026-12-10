import { randomUUID } from "node:crypto";

import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, describe, expect, it } from "vitest";

import { createBoardWithQr } from "@/application/boarding/board-with-qr";
import { BoardingError } from "@/domain/boarding/boarding";
import { buildQrPayload } from "@/domain/qr/qr-payload";
import { PrismaClient } from "@/generated/prisma/client";
import { prismaAuditLogger } from "@/infrastructure/audit/prisma-audit-logger";
import { PrismaBoardingStore } from "@/infrastructure/boarding/prisma-boarding-store";

const dbUrl = process.env.DATABASE_URL_TEST;

describe.skipIf(!dbUrl)("taquilla por tipo (integración)", () => {
  const prisma = dbUrl
    ? new PrismaClient({ adapter: new PrismaPg({ connectionString: dbUrl }) })
    : (null as unknown as PrismaClient);

  const createdIds = {
    dockIds: [] as string[],
    vesselIds: [] as string[],
    departureIds: [] as string[],
    userIds: [] as string[],
    deviceIds: [] as string[],
    fareIds: [] as string[],
  };

  afterAll(async () => {
    if (!prisma) return;
    if (createdIds.departureIds.length > 0) {
      await prisma.boarding.deleteMany({
        where: { departureId: { in: createdIds.departureIds } },
      });
      await prisma.departureVehicleSpaceCapacity.deleteMany({
        where: { departureId: { in: createdIds.departureIds } },
      });
      await prisma.departure.deleteMany({
        where: { id: { in: createdIds.departureIds } },
      });
    }
    if (createdIds.userIds.length > 0) {
      await prisma.walletTransaction.deleteMany({
        where: { wallet: { userId: { in: createdIds.userIds } } },
      });
      await prisma.sale.deleteMany({
        where: {
          OR: [
            { passengerId: { in: createdIds.userIds } },
            { registeredById: { in: createdIds.userIds } },
          ],
        },
      });
      await prisma.qrCredential.deleteMany({
        where: { userId: { in: createdIds.userIds } },
      });
      await prisma.vehicle.deleteMany({
        where: { ownerId: { in: createdIds.userIds } },
      });
      await prisma.wallet.deleteMany({
        where: { userId: { in: createdIds.userIds } },
      });
    }
    if (createdIds.fareIds.length > 0) {
      await prisma.fare.deleteMany({ where: { id: { in: createdIds.fareIds } } });
    }
    if (createdIds.deviceIds.length > 0) {
      // La bitácora (solo inserción) puede referenciarlos: limpieza de mejor esfuerzo.
      await prisma.authorizedDevice
        .deleteMany({ where: { id: { in: createdIds.deviceIds } } })
        .catch(() => undefined);
    }
    if (createdIds.vesselIds.length > 0) {
      await prisma.vessel.deleteMany({ where: { id: { in: createdIds.vesselIds } } });
    }
    if (createdIds.userIds.length > 0) {
      // La bitácora (solo inserción) puede referenciarlos: limpieza de mejor esfuerzo.
      await prisma.user
        .deleteMany({ where: { id: { in: createdIds.userIds } } })
        .catch(() => undefined);
    }
    if (createdIds.dockIds.length > 0) {
      // La bitácora (solo inserción) puede referenciarlos: limpieza de mejor esfuerzo.
      await prisma.dock
        .deleteMany({ where: { id: { in: createdIds.dockIds } } })
        .catch(() => undefined);
    }
    await prisma.$disconnect();
  });

  it("permite lancha y transbordador abordando a la vez y rechaza QR con vehículo en lancha sin cobrar", async () => {
    const tag = randomUUID().slice(0, 8);
    const now = new Date();

    const [originDock, destDock] = await Promise.all([
      prisma.dock.create({
        data: {
          code: `O${tag.slice(0, 6)}`,
          name: `Muelle Origen ${tag}`,
          latitude: "18.146000",
          longitude: "-94.415000",
        },
      }),
      prisma.dock.create({
        data: {
          code: `D${tag.slice(0, 6)}`,
          name: `Muelle Destino ${tag}`,
          latitude: "18.155000",
          longitude: "-94.405000",
        },
      }),
    ]);
    createdIds.dockIds.push(originDock.id, destDock.id);

    const [admin, passenger] = await Promise.all([
      prisma.user.create({
        data: {
          email: `admin.${tag}@pasolanchas.test`,
          passwordHash: "hash",
          fullName: "Admin Integración",
          role: "ADMIN",
          status: "ACTIVE",
          dockId: originDock.id,
        },
      }),
      prisma.user.create({
        data: {
          email: `pasajero.${tag}@pasolanchas.test`,
          passwordHash: "hash",
          fullName: "Pasajero Integración",
          role: "PASSENGER",
          status: "ACTIVE",
          wallet: { create: { balance: "100.00" } },
        },
      }),
    ]);
    createdIds.userIds.push(admin.id, passenger.id);

    const device = await prisma.authorizedDevice.create({
      data: {
        dockId: originDock.id,
        name: `Caja ${tag}`,
        deviceTokenHash: `tok-${tag}`,
        status: "APPROVED",
        requestedById: admin.id,
        approvedById: admin.id,
        approvedAt: now,
      },
    });
    createdIds.deviceIds.push(device.id);

    const vehicleType = await prisma.vehicleType.upsert({
      where: { name: "Automóvil" },
      update: {},
      create: { name: "Automóvil" },
    });

    const vehicle = await prisma.vehicle.create({
      data: {
        ownerId: passenger.id,
        vehicleTypeId: vehicleType.id,
        brand: "Nissan",
        model: "Versa",
        color: "Gris",
        plate: `T${tag.slice(0, 6).toUpperCase()}`,
      },
    });

    const qrCred = await prisma.qrCredential.create({
      data: {
        userId: passenger.id,
        totpSecretEnc: Buffer.from("secret"),
      },
    });

    // Asegura tarifas vigentes para BOAT GENERAL y FERRY VEHICLE (Automóvil)
    const [existingBoatFare, existingFerryCarFare] = await Promise.all([
      prisma.fare.findFirst({
        where: { vesselKind: "BOAT", category: "GENERAL", validTo: null },
      }),
      prisma.fare.findFirst({
        where: {
          vesselKind: "FERRY",
          category: "VEHICLE",
          vehicleTypeId: vehicleType.id,
          validTo: null,
        },
      }),
    ]);
    if (!existingBoatFare) {
      const f = await prisma.fare.create({
        data: {
          vesselKind: "BOAT",
          category: "GENERAL",
          amount: "8.00",
          validFrom: new Date(now.getTime() - 60_000),
          createdById: admin.id,
        },
      });
      createdIds.fareIds.push(f.id);
    }
    if (!existingFerryCarFare) {
      const f = await prisma.fare.create({
        data: {
          vesselKind: "FERRY",
          category: "VEHICLE",
          vehicleTypeId: vehicleType.id,
          amount: "15.00",
          validFrom: new Date(now.getTime() - 60_000),
          createdById: admin.id,
        },
      });
      createdIds.fareIds.push(f.id);
    }

    // Una embarcación nueva por salida (departures_one_active_per_vessel)
    const [boat, ferry] = await Promise.all([
      prisma.vessel.create({
        data: {
          code: `B${tag.slice(0, 6)}`,
          name: `Lancha ${tag}`,
          kind: "BOAT",
          registration: `REG-B-${tag}`,
          passengerCapacity: 10,
        },
      }),
      prisma.vessel.create({
        data: {
          code: `F${tag.slice(0, 6)}`,
          name: `Transbordador ${tag}`,
          kind: "FERRY",
          registration: `REG-F-${tag}`,
          passengerCapacity: 20,
        },
      }),
    ]);
    createdIds.vesselIds.push(boat.id, ferry.id);

    const [boatDep, ferryDep] = await Promise.all([
      prisma.departure.create({
        data: {
          vesselId: boat.id,
          vesselKind: "BOAT",
          originDockId: originDock.id,
          destinationDockId: destDock.id,
          status: "BOARDING",
          passengerCapacity: 10,
          arrivalConfirmedAt: now,
          arrivalConfirmedById: admin.id,
          boardingStartedAt: now,
        },
      }),
      prisma.departure.create({
        data: {
          vesselId: ferry.id,
          vesselKind: "FERRY",
          originDockId: originDock.id,
          destinationDockId: destDock.id,
          status: "BOARDING",
          passengerCapacity: 20,
          arrivalConfirmedAt: now,
          arrivalConfirmedById: admin.id,
          boardingStartedAt: now,
          vehicleCapacity: {
            create: [{ space: "CAR", capacity: 5, occupied: 0 }],
          },
        },
      }),
    ]);
    createdIds.departureIds.push(boatDep.id, ferryDep.id);

    const qrPedestrian = buildQrPayload({ credentialId: qrCred.id, code: "111111" });
    const qrWithVehicle = buildQrPayload({
      credentialId: qrCred.id,
      code: "222222",
      vehicleId: vehicle.id,
    });

    const boardWithQr = createBoardWithQr({
      verifier: {
        verify: async (raw) => {
          if (raw === qrPedestrian) {
            return { valid: true, userId: passenger.id, credentialId: qrCred.id, timeStep: 1001 };
          }
          if (raw === qrWithVehicle) {
            return {
              valid: true,
              userId: passenger.id,
              credentialId: qrCred.id,
              timeStep: 1002,
              vehicleId: vehicle.id,
            };
          }
          return { valid: false, reason: "TAMPERED" };
        },
      },
      store: new PrismaBoardingStore(prisma),
      auditLogger: prismaAuditLogger(prisma),
      clock: { now: () => now },
    });

    const actor = { adminId: admin.id, dockId: originDock.id, deviceId: device.id };

    // 1) QR con vehículo escaneado en modo Lancha se rechaza SIN cobrar ni crear abordaje
    await expect(boardWithQr({ qr: qrWithVehicle, vesselKind: "BOAT" }, actor)).rejects.toSatisfy(
      (err: unknown) => {
        return (
          err instanceof BoardingError &&
          err.code === "VEHICLE_NOT_ALLOWED_ON_BOAT" &&
          err.message ===
            "Este QR trae un vehículo. Cambia a Transbordador o pide al pasajero su QR de peatón."
        );
      },
    );

    const walletAfterReject = await prisma.wallet.findUniqueOrThrow({
      where: { userId: passenger.id },
    });
    expect(Number(walletAfterReject.balance)).toBe(100);
    expect(await prisma.boarding.count({ where: { departureId: boatDep.id } })).toBe(0);

    // 2) QR peatón en modo Lancha cae en la salida de lancha
    const boatRes = await boardWithQr({ qr: qrPedestrian, vesselKind: "BOAT" }, actor);
    expect(boatRes.vesselName).toBe(boat.name);

    // 3) QR con vehículo en modo Transbordador cae en la salida del transbordador
    const ferryRes = await boardWithQr({ qr: qrWithVehicle, vesselKind: "FERRY" }, actor);
    expect(ferryRes.vesselName).toBe(ferry.name);
    expect(ferryRes.vehicle?.plate).toBe(vehicle.plate);

    const [boatCount, ferryCount] = await Promise.all([
      prisma.boarding.count({ where: { departureId: boatDep.id, status: "BOARDED" } }),
      prisma.boarding.count({ where: { departureId: ferryDep.id, status: "BOARDED" } }),
    ]);
    expect(boatCount).toBe(1);
    expect(ferryCount).toBe(1);
  });
});
