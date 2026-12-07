/**
 * finishTrip de punta a punta contra PostgreSQL: cierra el viaje, crea la salida de regreso
 * y rechaza un segundo cierre.
 * Requieren `docker compose up -d` y `npm run db:test:prepare`.
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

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
  const finishTrip = createFinishTrip(
    new PrismaTripRepository(db),
    createReturnDeparture(new PrismaDepartureRepository(db), systemClock),
  );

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
    // Un chofer por viaje: la base permite un solo viaje en tránsito por chofer.
    const driver = await db.user.create({
      data: {
        email: `fin-chofer-${suffix}-${counter}@pasolanchas.test`,
        fullName: "Chofer de prueba",
        passwordHash: "x",
        role: "DRIVER",
      },
    });
    await db.vesselDriver.create({ data: { driverId: driver.id, vesselId: vessel.id } });
    const departure = await db.departure.create({
      data: {
        vesselKind: "BOAT",
        arrivalConfirmedAt: new Date(),
        vesselId: vessel.id,
        driverId: driver.id,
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
    // Los choferes de prueba se quedan: la bitácora (de solo inserción) los referencia.
    await db.$disconnect();
  });

  it("el regreso queda en la fila del otro muelle por confirmar llegada (ADR 0003)", async () => {
    const departure = await createInTransitDeparture();

    const result = await finishTrip({
      departureId: departure.id,
      actor: { userId: departure.driverId!, role: "DRIVER" },
    });

    const finished = await db.departure.findUniqueOrThrow({ where: { id: departure.id } });
    expect(finished.status).toBe("FINISHED");
    expect(finished.arrivedAt).not.toBeNull();
    expect(finished.finishedById).toBe(departure.driverId);

    const back = await db.departure.findUniqueOrThrow({ where: { id: result.returnDepartureId } });
    expect(back.status).toBe("QUEUED");
    expect(back.arrivalConfirmedAt).toBeNull();
    expect(back.boardingStartedAt).toBeNull();
    expect(back.returnOfId).toBe(departure.id);
    expect(back.originDockId).toBe(destinationDockId);
    expect(back.destinationDockId).toBe(originDockId);
    expect(back.vesselId).toBe(departure.vesselId);

    const actions = await db.auditLog.findMany({
      where: { entityId: back.id },
      select: { action: true },
    });
    expect(actions.map((x) => x.action)).toEqual(["TRIP_FINISHED_RETURN_QUEUED"]);
  });

  it("varios regresos sin confirmar quedan en la fila sin abrir abordaje", async () => {
    const departure = await createInTransitDeparture();
    const result = await finishTrip({
      departureId: departure.id,
      actor: { userId: departure.driverId!, role: "DRIVER" },
    });
    const back = await db.departure.findUniqueOrThrow({ where: { id: result.returnDepartureId } });
    expect(back.status).toBe("QUEUED");
    expect(back.queuePosition).not.toBeNull();
  });

  it("dos viajes que terminan al mismo tiempo quedan en posiciones distintas", async () => {
    const first = await createInTransitDeparture();
    const second = await createInTransitDeparture();
    const results = await Promise.all(
      [first, second].map((d) =>
        finishTrip({ departureId: d.id, actor: { userId: d.driverId!, role: "DRIVER" } }),
      ),
    );
    const backs = await db.departure.findMany({
      where: { id: { in: results.map((r) => r.returnDepartureId) } },
      select: { status: true, queuePosition: true },
    });
    const positions = backs.map((d) => d.queuePosition).filter((q) => q !== null);
    expect(new Set(positions).size).toBe(positions.length);
    expect(
      await db.departure.count({ where: { originDockId: destinationDockId, status: "BOARDING" } }),
    ).toBe(0);
  });

  it("rechaza un segundo cierre y no crea otro regreso", async () => {
    const departure = await createInTransitDeparture();
    const input = {
      departureId: departure.id,
      actor: { userId: departure.driverId!, role: "DRIVER" as const },
    };

    await finishTrip(input);
    await expect(finishTrip(input)).rejects.toThrow(DomainError);

    const returns = await db.departure.count({ where: { returnOfId: departure.id } });
    expect(returns).toBe(1);
  });
});
