/**
 * SOLO PARA PRUEBAS DE NAVEGADOR (taquilla.spec.ts y taquilla-venta.spec.ts): deja en la base
 * local una lancha abordando en Villa Allende y un pasajero con $100 y una credencial QR, y
 * escribe en la salida el texto del QR vigente (lo que el lector USB "teclearía").
 *
 *   npx tsx scripts/dev-e2e-boarding.ts            → prepara todo y escribe {"qr": "PL1…"}
 *   npx tsx scripts/dev-e2e-boarding.ts --qr-only  → solo el QR de la credencial ya creada
 *
 * Usa el muelle de Villa Allende para no chocar con la prueba de la fila (Coatzacoalcos).
 */
import { hash } from "@node-rs/argon2";
import { PrismaPg } from "@prisma/adapter-pg";
import { config } from "dotenv";

import { buildQrPayload, timeStepAt } from "../src/domain/qr/qr-payload";
import { PrismaClient } from "../src/generated/prisma/client";
import { decryptSecret, encryptSecret } from "../src/infrastructure/qr/secret-cipher";
import { codeForTimeStep, newSecret } from "../src/infrastructure/qr/totp";

config({ path: ".env.local", quiet: true });
config({ quiet: true });

const url = process.env.DATABASE_URL ?? "";
const signingSecret = process.env.QR_SIGNING_SECRET ?? "";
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
if (signingSecret.length < 32) {
  console.error("Falta QR_SIGNING_SECRET (mínimo 32 caracteres) en .env.local.");
  process.exit(1);
}

export const E2E_BOARDING_PASSENGER = "pasajero.abordaje@pasolanchas.test";
const VESSEL_CODE = "E2E-L1";
const NEXT_VESSEL_CODE = "E2E-L2";
const FERRY_VESSEL_CODE = "E2E-T1";
const STEP_SECONDS = 30;

const E2E_AUTO_PLATE = "E2E-AUTO1";
const E2E_MOTO_PLATE = "E2E-MOTO1";

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

async function currentQr(
  userId: string,
  stepOffset: number | "unused" = 0,
  vehicleId?: string,
): Promise<string> {
  const credential = await prisma.qrCredential.findFirstOrThrow({
    where: { userId, revokedAt: null },
  });
  const secret = decryptSecret(
    Buffer.from(credential.totpSecretEnc).toString("utf8"),
    signingSecret,
  );
  const nowStep = timeStepAt(Date.now(), STEP_SECONDS);
  let timeStep = nowStep + (stepOffset === "unused" ? 0 : stepOffset);
  if (stepOffset === "unused") {
    // El servidor acepta ±1 paso: se elige uno de esos que esta credencial aún no haya usado.
    const used = await prisma.boarding.findMany({
      where: { qrCredentialId: credential.id },
      select: { qrTimeStep: true },
    });
    const usedSteps = new Set(used.map((b) => Number(b.qrTimeStep)));
    const free = [nowStep, nowStep + 1, nowStep - 1].find((step) => !usedSteps.has(step));
    if (free === undefined) throw new Error("No hay un paso de QR libre; espera 30 s.");
    timeStep = free;
  }
  const code = await codeForTimeStep(secret, timeStep, STEP_SECONDS);
  return buildQrPayload({ credentialId: credential.id, code, vehicleId });
}

async function ensurePassengerVehicle(
  ownerId: string,
  space: "CAR" | "SMALL",
  data: { plate: string; brand: string; model: string; color: string },
): Promise<string> {
  const existing = await prisma.vehicle.findFirst({
    where: { ownerId, plate: data.plate },
    select: { id: true, deletedAt: true },
  });
  if (existing) {
    if (existing.deletedAt !== null) {
      await prisma.vehicle.update({
        where: { id: existing.id },
        data: { deletedAt: null },
      });
    }
    return existing.id;
  }
  const vehicleType = await prisma.vehicleType.findFirstOrThrow({
    where: { space, active: true },
    select: { id: true },
  });
  const created = await prisma.vehicle.create({
    data: {
      ownerId,
      vehicleTypeId: vehicleType.id,
      plate: data.plate,
      brand: data.brand,
      model: data.model,
      color: data.color,
    },
    select: { id: true },
  });
  return created.id;
}

async function prepare(options: { overflow?: boolean; ferry?: boolean } = {}): Promise<string> {
  const [val, coa] = await Promise.all([
    prisma.dock.findUniqueOrThrow({ where: { code: "VAL" } }),
    prisma.dock.findUniqueOrThrow({ where: { code: "COA" } }),
  ]);

  const passenger = await prisma.user.upsert({
    where: { email: E2E_BOARDING_PASSENGER },
    update: { status: "ACTIVE", deletedAt: null },
    create: {
      email: E2E_BOARDING_PASSENGER,
      fullName: "Pasajera de abordaje",
      passwordHash: await hash("PasoLanchas-dev-2026"),
      role: "PASSENGER",
      status: "ACTIVE",
      emailVerifiedAt: new Date(),
      privacyAcceptedAt: new Date(),
    },
  });
  const initialBalance = options.ferry ? "300.00" : "100.00";
  await prisma.wallet.upsert({
    where: { userId: passenger.id },
    update: { balance: initialBalance, version: { increment: 1 } },
    create: { userId: passenger.id, balance: initialBalance },
  });
  await prisma.qrCredential.updateMany({
    where: { userId: passenger.id, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  await prisma.qrCredential.create({
    data: {
      userId: passenger.id,
      totpSecretEnc: Buffer.from(encryptSecret(newSecret(), signingSecret)),
    },
  });

  const now = new Date();
  if (options.ferry) {
    await ensurePassengerVehicle(passenger.id, "CAR", {
      plate: E2E_AUTO_PLATE,
      brand: "Nissan",
      model: "Versa",
      color: "Blanco",
    });
    await ensurePassengerVehicle(passenger.id, "SMALL", {
      plate: E2E_MOTO_PLATE,
      brand: "Honda",
      model: "Cargo",
      color: "Rojo",
    });
    const ferry = await prisma.vessel.upsert({
      where: { code: FERRY_VESSEL_CODE },
      update: { status: "ACTIVE", passengerCapacity: 40 },
      create: {
        code: FERRY_VESSEL_CODE,
        name: "Transbordador de pruebas",
        kind: "FERRY",
        registration: "E2E-MAT-T1",
        passengerCapacity: 40,
      },
    });
    const staleFerry = await prisma.departure.findMany({
      where: {
        OR: [
          { originDockId: val.id, vesselKind: "FERRY", status: { in: ["BOARDING", "QUEUED"] } },
          {
            vesselId: ferry.id,
            status: { in: ["QUEUED", "BOARDING", "BOARDING_CLOSED", "CANCELLED"] },
          },
        ],
      },
      select: { id: true },
    });
    const staleFerryIds = staleFerry.map((d) => d.id);
    if (staleFerryIds.length > 0) {
      await prisma.boarding.updateMany({
        where: { departureId: { in: staleFerryIds }, status: "BOARDED" },
        data: {
          status: "CANCELLED",
          cancelReason: "Limpieza de pruebas de navegador",
          cancelledAt: now,
          refundMethod: "NONE",
          refundedAmount: "0.00",
        },
      });
      await prisma.departure.updateMany({
        where: { id: { in: staleFerryIds }, status: { not: "CANCELLED" } },
        data: { status: "CANCELLED", cancelReason: "Limpieza de pruebas de navegador" },
      });
    }
    await prisma.boarding.updateMany({
      where: {
        status: "BOARDED",
        OR: [{ passengerId: passenger.id }, { sale: { passengerId: passenger.id } }],
      },
      data: {
        status: "CANCELLED",
        cancelReason: "Limpieza de pruebas de navegador",
        cancelledAt: now,
        refundMethod: "NONE",
        refundedAmount: "0.00",
      },
    });
    await prisma.departure.create({
      data: {
        vesselId: ferry.id,
        vesselKind: "FERRY",
        originDockId: val.id,
        destinationDockId: coa.id,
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
    });
    return currentQr(passenger.id);
  }

  const vessel = await prisma.vessel.upsert({
    where: { code: VESSEL_CODE },
    update: { status: "ACTIVE", passengerCapacity: 5 },
    create: {
      code: VESSEL_CODE,
      name: "Lancha de pruebas",
      kind: "BOAT",
      registration: "E2E-MAT-L1",
      passengerCapacity: 5,
    },
  });
  const nextVessel = await prisma.vessel.upsert({
    where: { code: NEXT_VESSEL_CODE },
    update: { status: "ACTIVE", passengerCapacity: 5 },
    create: {
      code: NEXT_VESSEL_CODE,
      name: "Lancha siguiente E2E",
      kind: "BOAT",
      registration: "E2E-MAT-L2",
      passengerCapacity: 5,
    },
  });

  // Una sola salida abordando por muelle y tipo: se cierran las lanchas que hayan quedado de otra corrida.
  // Los datos deben quedar coherentes: una salida cancelada no deja abordajes "a bordo".
  const stale = await prisma.departure.findMany({
    where: {
      OR: [
        { originDockId: val.id, vesselKind: "BOAT", status: { in: ["BOARDING", "QUEUED"] } },
        {
          vesselId: { in: [vessel.id, nextVessel.id] },
          status: { in: ["QUEUED", "BOARDING", "BOARDING_CLOSED", "CANCELLED"] },
        },
      ],
    },
    select: { id: true },
  });
  const staleIds = stale.map((d) => d.id);
  await prisma.boarding.updateMany({
    where: { departureId: { in: staleIds }, status: "BOARDED" },
    data: {
      status: "CANCELLED",
      cancelReason: "Limpieza de pruebas de navegador",
      cancelledAt: now,
      refundMethod: "NONE",
      refundedAmount: "0.00",
    },
  });
  await prisma.departure.updateMany({
    where: { id: { in: staleIds }, status: { not: "CANCELLED" } },
    data: { status: "CANCELLED", cancelReason: "Limpieza de pruebas de navegador" },
  });
  // Boletos que el pasajero de pruebas haya dejado en otras salidas (p. ej. un transbordador).
  await prisma.boarding.updateMany({
    where: {
      status: "BOARDED",
      OR: [{ passengerId: passenger.id }, { sale: { passengerId: passenger.id } }],
    },
    data: {
      status: "CANCELLED",
      cancelReason: "Limpieza de pruebas de navegador",
      cancelledAt: now,
      refundMethod: "NONE",
      refundedAmount: "0.00",
    },
  });
  await prisma.departure.create({
    data: {
      vesselId: vessel.id,
      vesselKind: "BOAT",
      originDockId: val.id,
      destinationDockId: coa.id,
      status: "BOARDING",
      passengerCapacity: 5,
      occupiedSeats: options.overflow ? 3 : 0,
      arrivalConfirmedAt: now,
      boardingStartedAt: now,
    },
  });

  if (options.overflow) {
    await prisma.departure.create({
      data: {
        vesselId: nextVessel.id,
        vesselKind: "BOAT",
        originDockId: val.id,
        destinationDockId: coa.id,
        status: "QUEUED",
        queuePosition: 1,
        passengerCapacity: 5,
        arrivalConfirmedAt: now,
      },
    });
  }

  return currentQr(passenger.id);
}

async function main() {
  const qrOnly = process.argv.includes("--qr-only");
  const overflow = process.argv.includes("--overflow");
  const ferry = process.argv.includes("--ferry");
  const stepOffsetArg = process.argv.find((arg) => arg.startsWith("--step-offset="));
  const stepOffset = stepOffsetArg ? Number(stepOffsetArg.split("=")[1]) : 0;
  const vehicleArg = process.argv.find((arg) => arg.startsWith("--vehicle="));
  const vehicleKey = vehicleArg ? vehicleArg.split("=")[1] : undefined;

  let qr: string;
  if (qrOnly) {
    const user = await prisma.user.findUniqueOrThrow({
      where: { email: E2E_BOARDING_PASSENGER },
      select: { id: true },
    });
    let vehicleId: string | undefined;
    if (vehicleKey === "auto" || vehicleKey === "moto") {
      const plate = vehicleKey === "auto" ? E2E_AUTO_PLATE : E2E_MOTO_PLATE;
      const v = await prisma.vehicle.findFirstOrThrow({
        where: { ownerId: user.id, plate, deletedAt: null },
        select: { id: true },
      });
      vehicleId = v.id;
    }
    const unusedStep = process.argv.includes("--unused-step");
    qr = await currentQr(
      user.id,
      unusedStep ? "unused" : Number.isSafeInteger(stepOffset) ? stepOffset : 0,
      vehicleId,
    );
  } else {
    qr = await prepare({ overflow, ferry });
  }
  console.log(JSON.stringify({ qr }));
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
