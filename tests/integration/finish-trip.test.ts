/**
 * finishTrip de punta a punta contra PostgreSQL: cierra el viaje, crea la salida de regreso
 * y rechaza un segundo cierre.
 * Requieren `docker compose up -d` y `npm run db:test:prepare`.
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { createReturnDeparture } from "@/application/departures/create-return-departure";
import { systemClock } from "@/application/shared/ports";
import { createFinishTrip } from "@/application/trips/finish-trip";
import { DomainError } from "@/domain/shared/domain-error";
import { PrismaClient } from "@/generated/prisma/client";
import { PrismaDepartureRepository } from "@/infrastructure/departures/prisma-departure-repository";
import { PrismaTripRepository } from "@/infrastructure/trips/prisma-trip-repository";

const url = process.env.DATABASE_URL_TEST;
const prisma = url ? new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) }) : null;

describe.skipIf(!prisma)("terminar viaje de punta a punta", () => {
  const db = prisma!;
  const suffix = Date.now().toString(36);
  const audit = { log: vi.fn(async () => {}) };
  const finishTrip = createFinishTrip(
    new PrismaTripRepository(db),
    createReturnDeparture(new PrismaDepartureRepository(db), systemClock, audit),
  );

  let driverId: string;
  let originDockId: string;
  let destinationDockId: string;
  const vesselIds: string[] = [];
  const departureIds: string[] = [];
  let counter = 0;

  async function createInTransitDeparture() {
    const vessel = await db.vessel.create({
      data: {
        code: `F${suffix.slice(-6)}${++counter}`,
        name: `Lancha fin ${counter}`,
        kind: "BOAT",
        registration: `REG-F-${suffix}-${counter}`,
        passengerCapacity: 40,
      },
    });
    vesselIds.push(vessel.id);
    await db.vesselDriver.create({ data: { driverId, vesselId: vessel.id } });
    const departure = await db.departure.create({
      data: {
        vesselId: vessel.id,
        driverId,
        originDockId,
        destinationDockId,
        status: "IN_TRANSIT",
        passengerCapacity: 40,
        departedAt: new Date(),
      },
    });
    departureIds.push(departure.id);
    return departure;
  }

  beforeAll(async () => {
    const driver = await db.user.create({
      data: {
        email: `fin-chofer-${suffix}@pasolanchas.test`,
        fullName: "Chofer de prueba",
        passwordHash: "x",
        role: "DRIVER",
      },
    });
    const origin = await db.dock.create({
      data: {
        code: `FO${suffix}`.slice(0, 10),
        name: `Origen ${suffix}`,
        latitude: "18",
        longitude: "-94",
      },
    });
    const destination = await db.dock.create({
      data: {
        code: `FD${suffix}`.slice(0, 10),
        name: `Destino ${suffix}`,
        latitude: "18.1",
        longitude: "-94.1",
      },
    });
    driverId = driver.id;
    originDockId = origin.id;
    destinationDockId = destination.id;
  });

  afterAll(async () => {
    const created = await db.departure.findMany({
      where: { vesselId: { in: vesselIds } },
      select: { id: true },
    });
    await db.departure.deleteMany({ where: { id: { in: created.map((d) => d.id) } } });
    await db.vesselDriver.deleteMany({ where: { vesselId: { in: vesselIds } } });
    await db.vessel.deleteMany({ where: { id: { in: vesselIds } } });
    await db.dock.deleteMany({ where: { id: { in: [originDockId, destinationDockId] } } });
    await db.user.deleteMany({ where: { id: driverId } });
    await db.$disconnect();
  });

  it("cierra el viaje y encola el regreso con los muelles invertidos", async () => {
    const departure = await createInTransitDeparture();

    const result = await finishTrip({
      departureId: departure.id,
      actor: { userId: driverId, role: "DRIVER" },
    });

    const finished = await db.departure.findUniqueOrThrow({ where: { id: departure.id } });
    expect(finished.status).toBe("FINISHED");
    expect(finished.arrivedAt).not.toBeNull();
    expect(finished.finishedById).toBe(driverId);

    const back = await db.departure.findUniqueOrThrow({ where: { id: result.returnDepartureId } });
    expect(back.status).toBe("QUEUED");
    expect(back.returnOfId).toBe(departure.id);
    expect(back.originDockId).toBe(destinationDockId);
    expect(back.destinationDockId).toBe(originDockId);
    expect(back.vesselId).toBe(departure.vesselId);
  });

  it("rechaza un segundo cierre y no crea otro regreso", async () => {
    const departure = await createInTransitDeparture();
    const input = {
      departureId: departure.id,
      actor: { userId: driverId, role: "DRIVER" as const },
    };

    await finishTrip(input);
    await expect(finishTrip(input)).rejects.toThrow(DomainError);

    const returns = await db.departure.count({ where: { returnOfId: departure.id } });
    expect(returns).toBe(1);
  });
});
