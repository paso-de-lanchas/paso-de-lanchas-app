/**
 * PrismaTripRepository contra PostgreSQL: cambio a IN_TRANSIT, bitácora en la misma
 * transacción y el índice "departures_one_trip_per_driver" (un viaje por chofer).
 * Requieren `docker compose up -d` y `npm run db:test:prepare`.
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { PrismaClient } from "@/generated/prisma/client";
import { PrismaTripRepository } from "@/infrastructure/trips/prisma-trip-repository";

const url = process.env.DATABASE_URL_TEST;
const prisma = url ? new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) }) : null;

describe.skipIf(!prisma)("repositorio de viajes", () => {
  const db = prisma!;
  const repo = new PrismaTripRepository(db);
  const suffix = Date.now().toString(36);

  let driverId: string;
  let adminId: string;
  let originDockId: string;
  let destinationDockId: string;
  const vesselIds: string[] = [];
  const departureIds: string[] = [];
  let vesselCounter = 0;

  /** Una embarcación nueva por salida: la base permite una sola salida activa por embarcación. */
  async function createVessel() {
    const n = ++vesselCounter;
    const vessel = await db.vessel.create({
      data: {
        code: `V${suffix.slice(-6)}${n}`,
        name: `Lancha de prueba ${n}`,
        kind: "BOAT",
        registration: `REG-${suffix}-${n}`,
        passengerCapacity: 10,
      },
    });
    vesselIds.push(vessel.id);
    return vessel.id;
  }

  async function createDeparture(status: "BOARDING" | "BOARDING_CLOSED", withDriver = true) {
    const departure = await db.departure.create({
      data: {
        vesselKind: "BOAT",
        arrivalConfirmedAt: new Date(),
        startRequestedAt: new Date(),
        vesselId: await createVessel(),
        driverId: withDriver ? driverId : null,
        originDockId,
        destinationDockId,
        status,
        passengerCapacity: 10,
      },
    });
    departureIds.push(departure.id);
    return departure;
  }

  const startParams = (
    departureId: string,
    fromStatus: "BOARDING" | "BOARDING_CLOSED",
    startedById = driverId,
  ) => ({
    departureId,
    fromStatus,
    closedBoardingAt: fromStatus === "BOARDING" ? new Date() : null,
    departedAt: new Date(),
    startedById,
    // Actor nulo: la bitácora es de solo inserción y borrar a un usuario con eventos fallaría.
    audit: { userId: null, action: "TRIP_STARTED", details: { role: "DRIVER" } },
  });

  beforeAll(async () => {
    const driver = await db.user.create({
      data: {
        email: `viaje-chofer-${suffix}@pasolanchas.test`,
        fullName: "Chofer de prueba",
        passwordHash: "x",
        role: "DRIVER",
      },
    });
    const admin = await db.user.create({
      data: {
        email: `viaje-admin-${suffix}@pasolanchas.test`,
        fullName: "Admin de prueba",
        passwordHash: "x",
        role: "ADMIN",
      },
    });
    const origin = await db.dock.create({
      data: {
        code: `O${suffix}`.slice(0, 10),
        name: `Origen ${suffix}`,
        latitude: "18",
        longitude: "-94",
      },
    });
    const destination = await db.dock.create({
      data: {
        code: `X${suffix}`.slice(0, 10),
        name: `Destino ${suffix}`,
        latitude: "18.1",
        longitude: "-94.1",
      },
    });
    driverId = driver.id;
    adminId = admin.id;
    originDockId = origin.id;
    destinationDockId = destination.id;
  });

  afterAll(async () => {
    // La bitácora es inmutable: no se borra. Cada corrida usa ids nuevos.
    await db.departure.deleteMany({ where: { id: { in: departureIds } } });
    await db.vesselDriver.deleteMany({ where: { vesselId: { in: vesselIds } } });
    await db.vessel.deleteMany({ where: { id: { in: vesselIds } } });
    await db.dock.deleteMany({ where: { id: { in: [originDockId, destinationDockId] } } });
    await db.user.deleteMany({ where: { id: { in: [driverId, adminId] } } });
    await db.$disconnect();
  });

  it("inicia el viaje desde BOARDING_CLOSED y guarda quién y cuándo", async () => {
    const departure = await createDeparture("BOARDING_CLOSED");

    const result = await repo.startTripInTx(startParams(departure.id, "BOARDING_CLOSED"));

    expect(result.status).toBe("IN_TRANSIT");
    const row = await db.departure.findUniqueOrThrow({ where: { id: departure.id } });
    expect(row.status).toBe("IN_TRANSIT");
    expect(row.startedById).toBe(driverId);
    expect(row.departedAt).not.toBeNull();
    expect(row.version).toBe(departure.version + 1);
  });

  it("guarda la bitácora en la misma operación", async () => {
    // Sin chofer asignado, para no chocar con el viaje en tránsito del test anterior.
    const departure = await createDeparture("BOARDING_CLOSED", false);

    await repo.startTripInTx({
      ...startParams(departure.id, "BOARDING_CLOSED", adminId),
      audit: { userId: null, action: "TRIP_STARTED", details: { role: "ADMIN" } },
    });

    const logs = await db.auditLog.count({
      where: { entity: "departures", entityId: departure.id, action: "TRIP_STARTED" },
    });
    expect(logs).toBe(1);
  });

  it("desde BOARDING cierra el abordaje y guarda boardingClosedAt", async () => {
    const departure = await createDeparture("BOARDING", false);

    await repo.startTripInTx(startParams(departure.id, "BOARDING"));

    const row = await db.departure.findUniqueOrThrow({ where: { id: departure.id } });
    expect(row.status).toBe("IN_TRANSIT");
    expect(row.boardingClosedAt).not.toBeNull();
  });

  it("rechaza un segundo viaje en tránsito del mismo chofer y no deja rastro", async () => {
    // El chofer ya tiene en tránsito la salida del primer test (embarcación distinta).
    const second = await createDeparture("BOARDING_CLOSED");

    await expect(
      repo.startTripInTx(startParams(second.id, "BOARDING_CLOSED")),
    ).rejects.toMatchObject({ code: "DRIVER_ALREADY_IN_TRANSIT" });

    // La transacción se deshizo: sigue cerrada y sin bitácora.
    const row = await db.departure.findUniqueOrThrow({ where: { id: second.id } });
    expect(row.status).toBe("BOARDING_CLOSED");
    expect(row.startedById).toBeNull();
    const logs = await db.auditLog.count({ where: { entity: "departures", entityId: second.id } });
    expect(logs).toBe(0);
  });

  it("rechaza si el estado ya no es el esperado (cambio concurrente)", async () => {
    const departure = await createDeparture("BOARDING_CLOSED", false);

    // Se espera BOARDING, pero la salida ya está en BOARDING_CLOSED.
    await expect(repo.startTripInTx(startParams(departure.id, "BOARDING"))).rejects.toMatchObject({
      code: "CONCURRENT_DEPARTURE_UPDATE",
    });
  });

  it("isDriverAssignedToVessel solo cuenta asignaciones activas", async () => {
    const assignedVesselId = await createVessel();
    const otherVesselId = await createVessel();
    const assignment = await db.vesselDriver.create({
      data: { driverId, vesselId: assignedVesselId },
    });

    expect(await repo.isDriverAssignedToVessel(driverId, assignedVesselId)).toBe(true);
    expect(await repo.isDriverAssignedToVessel(driverId, otherVesselId)).toBe(false);

    await db.vesselDriver.update({
      where: { id: assignment.id },
      data: { unassignedAt: new Date() },
    });
    expect(await repo.isDriverAssignedToVessel(driverId, assignedVesselId)).toBe(false);
  });
});
