/**
 * El repositorio de choferes trabaja dentro de la transacción que recibe: si la bitácora
 * (u otro paso) falla, la asignación no queda guardada. Requiere la base de pruebas.
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createAssignDriverToVessel } from "@/application/drivers/assign-driver-to-vessel";
import { PrismaClient } from "@/generated/prisma/client";
import { PrismaDriverRepository } from "@/infrastructure/drivers/prisma-driver.repository";

const url = process.env.DATABASE_URL_TEST;
const prisma = url ? new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) }) : null;

describe.skipIf(!prisma)("repositorio de choferes dentro de una transacción", () => {
  const db = prisma!;
  const suffix = Date.now().toString(36);
  let driverId: string;
  let vesselId: string;

  beforeAll(async () => {
    const driver = await db.user.create({
      data: {
        email: `tx-chofer-${suffix}@pasolanchas.test`,
        fullName: "Chofer de transacción",
        passwordHash: "x",
        role: "DRIVER",
        status: "ACTIVE",
      },
    });
    driverId = driver.id;
    const vessel = await db.vessel.create({
      data: {
        code: `TX${suffix.slice(-6)}`,
        name: "Lancha de transacción",
        kind: "BOAT",
        registration: `REG-TX-${suffix}`,
        passengerCapacity: 10,
      },
    });
    vesselId = vessel.id;
  });

  afterAll(async () => {
    await db.vesselDriver.deleteMany({ where: { vesselId } });
    await db.vessel.delete({ where: { id: vesselId } });
    await db.user.delete({ where: { id: driverId } });
    await db.$disconnect();
  });

  it("si algo falla después de asignar, la asignación se deshace", async () => {
    await expect(
      db.$transaction(async (tx) => {
        await createAssignDriverToVessel(new PrismaDriverRepository(tx))({ driverId, vesselId });
        throw new Error("falla la bitácora");
      }),
    ).rejects.toThrow("falla la bitácora");

    expect(await db.vesselDriver.count({ where: { driverId, vesselId } })).toBe(0);
  });

  it("si todo sale bien, la asignación queda guardada", async () => {
    await db.$transaction(async (tx) => {
      await createAssignDriverToVessel(new PrismaDriverRepository(tx))({ driverId, vesselId });
    });
    expect(await db.vesselDriver.count({ where: { driverId, vesselId, unassignedAt: null } })).toBe(
      1,
    );
  });
});
