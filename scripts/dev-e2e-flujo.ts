/**
 * SOLO PARA LA PRUEBA DE PUNTA A PUNTA (tests/e2e/flujo-completo.spec.ts): deja en la base local
 * una lancha propia (FLUJO-01) con su chofer, sin salidas, y libera el abordaje de Coatzacoalcos
 * (si quedó una salida abordando de corridas anteriores, se cierra su abordaje).
 *
 *   npx tsx scripts/dev-e2e-flujo.ts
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

export const FLOW_DRIVER = {
  email: "chofer.flujo@pasolanchas.test",
  password: "Flujo-2026-lancha",
};

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

async function main() {
  const coa = await prisma.dock.findUniqueOrThrow({ where: { code: "COA" } });

  const driver = await prisma.user.upsert({
    where: { email: FLOW_DRIVER.email },
    create: {
      email: FLOW_DRIVER.email,
      fullName: "Chofer de punta a punta",
      passwordHash: await hash(FLOW_DRIVER.password),
      role: "DRIVER",
      status: "ACTIVE",
      emailVerifiedAt: new Date(),
      mustChangePassword: false,
    },
    update: {
      passwordHash: await hash(FLOW_DRIVER.password),
      role: "DRIVER",
      status: "ACTIVE",
      failedLoginAttempts: 0,
      lockedUntil: null,
      mustChangePassword: false,
    },
  });

  const vessel = await prisma.vessel.upsert({
    where: { code: "FLUJO-01" },
    create: {
      code: "FLUJO-01",
      name: "Lancha de punta a punta",
      kind: "BOAT",
      registration: "MAT-FLUJO-01",
      passengerCapacity: 12,
      status: "ACTIVE",
    },
    update: { status: "ACTIVE", passengerCapacity: 12 },
  });

  // Sus salidas anteriores ya no deben estar activas (se terminan; no se borran por la bitácora).
  await prisma.departure.updateMany({
    where: {
      vesselId: vessel.id,
      status: { in: ["QUEUED", "BOARDING", "BOARDING_CLOSED", "IN_TRANSIT"] },
    },
    data: { status: "CANCELLED", queuePosition: null, cancelReason: "Limpieza de prueba E2E" },
  });

  const now = new Date();
  await prisma.vesselDriver.updateMany({
    where: { OR: [{ vesselId: vessel.id }, { driverId: driver.id }], unassignedAt: null },
    data: { unassignedAt: now, activeSince: null },
  });
  await prisma.vesselDriver.create({
    data: { vesselId: vessel.id, driverId: driver.id, activeSince: now },
  });

  // Coatzacoalcos debe poder abrir abordaje para FLUJO-01.
  await prisma.departure.updateMany({
    where: { originDockId: coa.id, status: "BOARDING" },
    data: { status: "BOARDING_CLOSED", boardingClosedAt: new Date() },
  });

  console.log(JSON.stringify({ vessel: vessel.code }));
}

main().finally(() => prisma.$disconnect());
