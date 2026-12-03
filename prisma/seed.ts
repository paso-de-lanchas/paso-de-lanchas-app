/**
 * Datos de ejemplo para desarrollo local: `npm run db:seed`.
 * Se puede ejecutar varias veces (usa upsert). NUNCA pongas aquí datos reales.
 *
 * Cuentas de prueba (todas con la contraseña de SEED_PASSWORD):
 *   superadmin@pasolanchas.test   Superadministrador
 *   admin.coa@pasolanchas.test    Administrador del muelle Coatzacoalcos
 *   admin.val@pasolanchas.test    Administrador del muelle Villa Allende
 *   chofer1@pasolanchas.test      Chofer
 *   chofer.temporal@pasolanchas.test  Chofer con contraseña temporal (debe cambiarla al entrar)
 *   pasajero@pasolanchas.test     Pasajero con $100 de saldo
 *
 * Las tarifas, capacidades y coordenadas son APROXIMADAS hasta la visita de campo.
 */
import { hash } from "@node-rs/argon2";
import { PrismaPg } from "@prisma/adapter-pg";
import { config } from "dotenv";

import { PrismaClient } from "../src/generated/prisma/client";
import { DOCK_COORDINATES } from "../src/domain/map/crossing-route";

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
  const coa = await prisma.dock.upsert({
    where: { code: "COA" },
    update: {
      name: "Coatzacoalcos",
      latitude: DOCK_COORDINATES.COA.latitude.toFixed(6),
      longitude: DOCK_COORDINATES.COA.longitude.toFixed(6),
    },
    create: {
      code: "COA",
      name: "Coatzacoalcos",
      latitude: DOCK_COORDINATES.COA.latitude.toFixed(6),
      longitude: DOCK_COORDINATES.COA.longitude.toFixed(6),
    },
  });
  const val = await prisma.dock.upsert({
    where: { code: "VAL" },
    update: {
      name: "Villa Allende",
      latitude: DOCK_COORDINATES.VAL.latitude.toFixed(6),
      longitude: DOCK_COORDINATES.VAL.longitude.toFixed(6),
    },
    create: {
      code: "VAL",
      name: "Villa Allende",
      latitude: DOCK_COORDINATES.VAL.latitude.toFixed(6),
      longitude: DOCK_COORDINATES.VAL.longitude.toFixed(6),
    },
  });

  // --- Horario de servicio (06:00 a 22:00 todos los días, a confirmar)
  for (const dock of [coa, val]) {
    for (let weekday = 0; weekday <= 6; weekday++) {
      await prisma.serviceHour.upsert({
        where: { dockId_weekday: { dockId: dock.id, weekday } },
        update: {},
        create: {
          dockId: dock.id,
          weekday,
          opensAt: new Date("1970-01-01T06:00:00Z"),
          closesAt: new Date("1970-01-01T22:00:00Z"),
        },
      });
    }
  }

  // --- Tipos de vehículo (transbordador)
  const vehicleTypeNames = ["Automóvil", "Motocicleta", "Camioneta", "Bicicleta"];
  const vehicleTypes = new Map<string, number>();
  for (const name of vehicleTypeNames) {
    const vt = await prisma.vehicleType.upsert({ where: { name }, update: {}, create: { name } });
    vehicleTypes.set(name, vt.id);
  }

  // --- Usuarios de prueba
  const user = (
    email: string,
    fullName: string,
    role: "PASSENGER" | "DRIVER" | "ADMIN" | "SUPERADMIN",
    dockId?: string,
    mustChangePassword = false,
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
      },
    });

  const superadmin = await user(
    "superadmin@pasolanchas.test",
    "Superadministrador de prueba",
    "SUPERADMIN",
  );
  const adminCoa = await user("admin.coa@pasolanchas.test", "Admin Coatzacoalcos", "ADMIN", coa.id);
  await user("admin.val@pasolanchas.test", "Admin Villa Allende", "ADMIN", val.id);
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
      passengerCapacity: 60,
      status: "ACTIVE",
    },
    {
      code: "T-02",
      name: "Transbordador 02 «Grijalva»",
      kind: "FERRY",
      registration: "SEED-T02",
      color: "Gris",
      passengerCapacity: 60,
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
      for (const [name, capacity] of [
        ["Automóvil", 12],
        ["Motocicleta", 10],
        ["Camioneta", 6],
      ] as const) {
        await prisma.vesselVehicleCapacity.upsert({
          where: {
            vesselId_vehicleTypeId: { vesselId: vessel.id, vehicleTypeId: vehicleTypes.get(name)! },
          },
          update: { capacity },
          create: { vesselId: vessel.id, vehicleTypeId: vehicleTypes.get(name)!, capacity },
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
          data: { vesselId: vessel.id, driverId: assignedDriverId },
        });
      }
    }
  }

  // --- Tarifas vigentes (de ejemplo; transbordador según prensa: $15 auto, $5 moto, $1 peatón)
  if ((await prisma.fare.count()) === 0) {
    await prisma.fare.createMany({
      data: [
        { vesselKind: "BOAT", category: "GENERAL", amount: "10.00", createdById: superadmin.id },
        { vesselKind: "BOAT", category: "STUDENT", amount: "5.00", createdById: superadmin.id },
        { vesselKind: "BOAT", category: "INAPAM", amount: "5.00", createdById: superadmin.id },
        { vesselKind: "FERRY", category: "PEDESTRIAN", amount: "1.00", createdById: superadmin.id },
        {
          vesselKind: "FERRY",
          category: "VEHICLE",
          vehicleTypeId: vehicleTypes.get("Automóvil"),
          amount: "15.00",
          createdById: superadmin.id,
        },
        {
          vesselKind: "FERRY",
          category: "VEHICLE",
          vehicleTypeId: vehicleTypes.get("Motocicleta"),
          amount: "5.00",
          createdById: superadmin.id,
        },
        {
          vesselKind: "FERRY",
          category: "VEHICLE",
          vehicleTypeId: vehicleTypes.get("Camioneta"),
          amount: "20.00",
          createdById: superadmin.id,
        },
      ],
    });
  }

  // --- Reglas configurables
  const settings: Record<string, unknown> = {
    max_tickets_per_sale: 5, // PENDIENTE: definir con el equipo
    qr_step_seconds: 30,
    topup_min: 10,
    topup_max: 2000,
    session_timeout_minutes_staff: 30,
    max_failed_logins: 5,
    lockout_minutes: 15, // bloqueo temporal del personal tras los intentos fallidos
    crossing_minutes: 10,
    max_trip_minutes: 60, // más de esto en tránsito dispara el aviso al admin (RF-076)
  };

  for (const [key, value] of Object.entries(settings)) {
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

  // PENDIENTE: confirmar en campo con operación de muelles
  await prisma.systemSetting.upsert({
    where: { key: "max_boarding_minutes" },
    update: {},
    create: {
      key: "max_boarding_minutes",
      value: { minutes: 20 },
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
