/**
 * Datos de ejemplo para desarrollo local: `npm run db:seed`.
 * Se puede ejecutar varias veces (usa upsert). NUNCA pongas aquí datos reales.
 *
 * Cuentas de prueba (todas con la contraseña de SEED_PASSWORD):
 *   superadmin@pasolanchas.test   Superadministrador
 *   admin.coa@pasolanchas.test    Administrador del muelle Coatzacoalcos
 *   admin.val@pasolanchas.test    Administrador del muelle Villa Allende
 *   admin.coa.lanchas@pasolanchas.test        Administrador de Coatzacoalcos, área Lanchas
 *   admin.coa.transbordador@pasolanchas.test  Administrador de Coatzacoalcos, área Transbordador
 *   chofer1@pasolanchas.test      Chofer
 *   chofer.temporal@pasolanchas.test  Chofer con contraseña temporal (debe cambiarla al entrar)
 *   pasajero@pasolanchas.test     Pasajero con $100 de saldo
 *
 * Las tarifas, capacidades y coordenadas son APROXIMADAS hasta la visita de campo.
 */
import { hash } from "@node-rs/argon2";
import { PrismaPg } from "@prisma/adapter-pg";
import { config } from "dotenv";

import { DEFAULT_PASSENGER_CAPACITY } from "../src/domain/fleet/default-capacities";
import { DEFAULT_FERRY_SPACE_CAPACITY, VEHICLE_SPACES } from "../src/domain/fleet/vehicle-space";
import { PrismaClient } from "../src/generated/prisma/client";
import {
  DEFAULT_FARES_CATALOG,
  DEFAULT_SERVICE_HOURS,
  DEFAULT_SYSTEM_SETTINGS,
  DOCKS_CATALOG,
  VEHICLE_TYPES_CATALOG,
} from "./catalog-data";

config({ path: ".env.local", quiet: true });
config({ quiet: true });

const SEED_PASSWORD = "PasoLanchas-dev-2026";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

async function main() {
  const passwordHash = await hash(SEED_PASSWORD);
  const now = new Date();

  // --- Muelles (coordenadas reales de OpenStreetMap; se actualizan si ya existían)
  const docksByCode = new Map<string, { id: string; code: string }>();
  for (const dockData of DOCKS_CATALOG) {
    const dock = await prisma.dock.upsert({
      where: { code: dockData.code },
      update: {
        name: dockData.name,
        latitude: dockData.latitude,
        longitude: dockData.longitude,
      },
      create: dockData,
    });
    docksByCode.set(dock.code, dock);
  }
  const coa = docksByCode.get("COA")!;
  const val = docksByCode.get("VAL")!;

  // --- Horario de servicio (06:00 a 22:00 todos los días, a confirmar)
  for (const dock of [coa, val]) {
    for (const weekday of DEFAULT_SERVICE_HOURS.weekdays) {
      await prisma.serviceHour.upsert({
        where: { dockId_weekday: { dockId: dock.id, weekday } },
        update: {},
        create: {
          dockId: dock.id,
          weekday,
          opensAt: new Date(DEFAULT_SERVICE_HOURS.opensAtIso),
          closesAt: new Date(DEFAULT_SERVICE_HOURS.closesAtIso),
        },
      });
    }
  }

  // --- Tipos de vehículo (transbordador)
  const vehicleTypes = new Map<string, number>();
  for (const item of VEHICLE_TYPES_CATALOG) {
    const vt = await prisma.vehicleType.upsert({
      where: { name: item.name },
      update: { space: item.space, requiresPlate: item.requiresPlate },
      create: { name: item.name, space: item.space, requiresPlate: item.requiresPlate },
    });
    vehicleTypes.set(item.name, vt.id);
  }

  // --- Usuarios de prueba
  const user = (
    email: string,
    fullName: string,
    role: "PASSENGER" | "DRIVER" | "ADMIN" | "SUPERADMIN",
    dockId?: string,
    mustChangePassword = false,
    vesselScope: "BOAT" | "FERRY" | null = null,
  ) =>
    prisma.user.upsert({
      where: { email },
      update: {},
      create: {
        email,
        fullName,
        role,
        dockId,
        passwordHash,
        status: "ACTIVE",
        emailVerifiedAt: now,
        privacyAcceptedAt: now,
        mustChangePassword,
        vesselScope,
      },
    });

  const superadmin = await user(
    "superadmin@pasolanchas.test",
    "Superadministrador de prueba",
    "SUPERADMIN",
  );
  const adminCoa = await user("admin.coa@pasolanchas.test", "Admin Coatzacoalcos", "ADMIN", coa.id);
  await user("admin.val@pasolanchas.test", "Admin Villa Allende", "ADMIN", val.id);
  // Administradores especializados (área): cada uno opera solo su fila en su computadora.
  await user(
    "admin.coa.lanchas@pasolanchas.test",
    "Admin Coatzacoalcos · Lanchas",
    "ADMIN",
    coa.id,
    false,
    "BOAT",
  );
  await user(
    "admin.coa.transbordador@pasolanchas.test",
    "Admin Coatzacoalcos · Transbordador",
    "ADMIN",
    coa.id,
    false,
    "FERRY",
  );
  const driver = await user("chofer1@pasolanchas.test", "Chofer de prueba", "DRIVER");
  const driverRamon = await user("ramon.cruz@pasolanchas.test", "Ramón Cruz Hernández", "DRIVER");
  const driverEduardo = await user(
    "eduardo.lara@pasolanchas.test",
    "Eduardo Lara Domínguez",
    "DRIVER",
  );
  // Como si el superadministrador acabara de crearla (#41): al entrar pide cambiar la contraseña.
  await user(
    "chofer.temporal@pasolanchas.test",
    "Chofer con contraseña temporal",
    "DRIVER",
    undefined,
    true,
  );
  const passenger = await user("pasajero@pasolanchas.test", "Pasajera de prueba", "PASSENGER");

  await prisma.wallet.upsert({
    where: { userId: passenger.id },
    update: {},
    create: { userId: passenger.id, balance: "100.00" },
  });

  // --- Computadora autorizada de la taquilla de Coatzacoalcos
  await prisma.authorizedDevice.upsert({
    where: { deviceTokenHash: "seed-device-coa-1" },
    update: {},
    create: {
      dockId: coa.id,
      name: "Taquilla COA 1",
      deviceTokenHash: "seed-device-coa-1",
      status: "APPROVED",
      requestedById: adminCoa.id,
      approvedById: superadmin.id,
      approvedAt: now,
    },
  });

  // --- Flota: 2 lanchas activas (40 lugares), 1 embargada y 2 transbordadores (uno descompuesto)
  const vessels = [
    {
      code: "L-01",
      name: "Lancha 01 «Tonalá»",
      kind: "BOAT",
      registration: "SEED-L01",
      color: "Azul",
      passengerCapacity: 40,
      status: "ACTIVE",
    },
    {
      code: "L-02",
      name: "Lancha 02 «Allende»",
      kind: "BOAT",
      registration: "SEED-L02",
      color: "Roja",
      passengerCapacity: 40,
      status: "ACTIVE",
    },
    {
      code: "L-03",
      name: "Lancha 03 «Coatza»",
      kind: "BOAT",
      registration: "SEED-L03",
      color: "Verde",
      passengerCapacity: 40,
      status: "SEIZED",
    },
    {
      code: "T-01",
      name: "Transbordador 01 «Río Coatzacoalcos»",
      kind: "FERRY",
      registration: "SEED-T01",
      color: "Blanco",
      passengerCapacity: DEFAULT_PASSENGER_CAPACITY.FERRY,
      status: "ACTIVE",
    },
    {
      code: "T-02",
      name: "Transbordador 02 «Grijalva»",
      kind: "FERRY",
      registration: "SEED-T02",
      color: "Gris",
      passengerCapacity: DEFAULT_PASSENGER_CAPACITY.FERRY,
      status: "OUT_OF_SERVICE",
    },
  ] as const;

  const driverByVesselCode: Record<string, string> = {
    "L-01": driver.id,
    "L-02": driverRamon.id,
    "T-01": driverEduardo.id,
  };

  for (const v of vessels) {
    const vessel = await prisma.vessel.upsert({
      where: { code: v.code },
      update: {
        name: v.name,
        color: v.color,
        passengerCapacity: v.passengerCapacity,
      },
      create: v,
    });
    if (v.kind === "FERRY") {
      for (const space of VEHICLE_SPACES) {
        const capacity = DEFAULT_FERRY_SPACE_CAPACITY[space];
        await prisma.vesselVehicleSpaceCapacity.upsert({
          where: {
            vesselId_space: { vesselId: vessel.id, space },
          },
          update: { capacity },
          create: { vesselId: vessel.id, space, capacity },
        });
      }
    }
    const assignedDriverId = driverByVesselCode[v.code];
    if (assignedDriverId) {
      const existingActive = await prisma.vesselDriver.findFirst({
        where: {
          unassignedAt: null,
          OR: [{ vesselId: vessel.id }, { driverId: assignedDriverId }],
        },
      });
      if (!existingActive) {
        await prisma.vesselDriver.create({
          data: { vesselId: vessel.id, driverId: assignedDriverId, activeSince: now },
        });
      } else if (
        existingActive.vesselId === vessel.id &&
        existingActive.driverId === assignedDriverId &&
        !existingActive.activeSince
      ) {
        await prisma.vesselDriver.update({
          where: { id: existingActive.id },
          data: { activeSince: now },
        });
      }
    }
  }

  // --- Tarifas vigentes (de ejemplo; transbordador según prensa: $15 auto, $5 moto, $1 peatón)
  if ((await prisma.fare.count()) === 0) {
    await prisma.fare.createMany({
      data: DEFAULT_FARES_CATALOG.map((fare) => ({
        vesselKind: fare.vesselKind,
        category: fare.category,
        vehicleTypeId: fare.vehicleTypeName ? vehicleTypes.get(fare.vehicleTypeName) : undefined,
        amount: fare.amount,
        createdById: superadmin.id,
      })),
    });
  }

  // --- Reglas configurables
  for (const [key, value] of Object.entries(DEFAULT_SYSTEM_SETTINGS)) {
    await prisma.systemSetting.upsert({
      where: { key },
      update: {},
      create: { key, value: value as never, updatedById: superadmin.id },
    });
  }

  if ((await prisma.announcement.count()) === 0)
    await prisma.announcement.create({
      data: {
        title: "Bienvenido a Paso de Lanchas",
        message: "Aviso de ejemplo para ambos muelles.",
        createdById: adminCoa.id,
      },
    });

  console.log("Datos de ejemplo cargados.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
