/**
 * SOLO PARA LA PRUEBA DE PUNTA A PUNTA (tests/e2e/salir-de-fila.spec.ts): deja en la base local
 * un chofer y una lancha propios (SF-01) formados en fila confirmada en Coatzacoalcos, sin tocar
 * salidas abordando ni otras embarcaciones de pruebas paralelas.
 *
 *   npx tsx scripts/dev-e2e-salir-fila.ts
 */
import { hash } from "@node-rs/argon2";
import { PrismaPg } from "@prisma/adapter-pg";
import { config } from "dotenv";

import { PrismaClient } from "../src/generated/prisma/client";

config({ path: ".env.local", quiet: true });
config({ quiet: true });

const url = process.env.DATABASE_URL ?? "";
const host = (() => {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
})();
if (!["localhost", "127.0.0.1", "db"].includes(host)) {
  console.error("Este script solo corre contra la base local de Docker. No se cambió nada.");
  process.exit(1);
}

const DRIVER = {
  email: "chofer.salirfila@pasolanchas.test",
  password: "SalirFila-2026-lancha",
};

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

async function main() {
  const [coa, val, adminCoa] = await Promise.all([
    prisma.dock.findUniqueOrThrow({ where: { code: "COA" } }),
    prisma.dock.findUniqueOrThrow({ where: { code: "VAL" } }),
    prisma.user.findUniqueOrThrow({ where: { email: "admin.coa@pasolanchas.test" } }),
  ]);

  const driver = await prisma.user.upsert({
    where: { email: DRIVER.email },
    create: {
      email: DRIVER.email,
      fullName: "Chofer Salir Fila",
      passwordHash: await hash(DRIVER.password),
      role: "DRIVER",
      status: "ACTIVE",
      emailVerifiedAt: new Date(),
      mustChangePassword: false,
    },
    update: {
      passwordHash: await hash(DRIVER.password),
      role: "DRIVER",
      status: "ACTIVE",
      failedLoginAttempts: 0,
      lockedUntil: null,
      mustChangePassword: false,
    },
  });

  const vessel = await prisma.vessel.upsert({
    where: { code: "SF-01" },
    create: {
      code: "SF-01",
      name: "Lancha Salir Fila",
      kind: "BOAT",
      registration: "MAT-SF-01",
      passengerCapacity: 12,
      status: "ACTIVE",
    },
    update: { status: "ACTIVE", passengerCapacity: 12 },
  });

  await prisma.departure.updateMany({
    where: {
      vesselId: vessel.id,
      status: { in: ["QUEUED", "BOARDING", "BOARDING_CLOSED", "IN_TRANSIT"] },
    },
    data: {
      status: "CANCELLED",
      queuePosition: null,
      queueExitRequestedAt: null,
      queueExitRequestedById: null,
      cancelReason: "Limpieza de prueba E2E salir de fila",
    },
  });

  const now = new Date();
  await prisma.vesselDriver.updateMany({
    where: { OR: [{ vesselId: vessel.id }, { driverId: driver.id }], unassignedAt: null },
    data: { unassignedAt: now, activeSince: null },
  });
  await prisma.vesselDriver.create({
    data: { vesselId: vessel.id, driverId: driver.id, activeSince: now },
  });

  const maxQueue = await prisma.departure.aggregate({
    where: { originDockId: coa.id, vesselKind: "BOAT", status: "QUEUED" },
    _max: { queuePosition: true },
  });
  const nextPos = (maxQueue._max.queuePosition ?? 0) + 1;

  await prisma.departure.create({
    data: {
      vesselId: vessel.id,
      vesselKind: "BOAT",
      driverId: driver.id,
      originDockId: coa.id,
      destinationDockId: val.id,
      status: "QUEUED",
      queuePosition: nextPos,
      passengerCapacity: vessel.passengerCapacity,
      arrivalConfirmedAt: now,
      arrivalConfirmedById: adminCoa.id,
    },
  });

  console.log(JSON.stringify({ vessel: vessel.code, queuePosition: nextPos }));
}

main().finally(() => prisma.$disconnect());
