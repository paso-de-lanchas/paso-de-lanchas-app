/**
 * Arranque seguro de producción para Paso de Lanchas.
 *
 * Pensado para ejecutarse desde la computadora del PO apuntando a Neon con la cadena directa:
 *   $env:DATABASE_URL = 'postgresql://…'; npm run prod:arranque -- estado; Remove-Item Env:DATABASE_URL
 *
 * Por seguridad, este script NO carga `.env.local`: exige `DATABASE_URL` explícita en el entorno.
 * Nunca imprime la cadena de conexión ni contraseñas (salvo la contraseña temporal recién creada,
 * una sola vez).
 */
import { randomInt } from "node:crypto";
import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { stdin as input, stdout as output } from "node:process";
import { createInterface } from "node:readline/promises";

import { PrismaPg } from "@prisma/adapter-pg";

import {
  DEFAULT_FARES_CATALOG,
  DEFAULT_SERVICE_HOURS,
  DEFAULT_SYSTEM_SETTINGS,
  DOCKS_CATALOG,
  VEHICLE_TYPES_CATALOG,
} from "../prisma/catalog-data";
import { generateTemporaryPassword } from "../src/domain/staff/temporary-password";
import { PrismaClient } from "../src/generated/prisma/client";
import { argon2PasswordHasher } from "../src/infrastructure/auth/argon2-password-hasher";
import {
  type AppliedMigrationRow,
  buildEstadoRecommendations,
  checkLocalDatabaseGuard,
  compareMigrations,
  evaluateSuperadminDeviceApproval,
  expectedConfirmationPhrase,
  inspectDatabaseUrl,
  isConfirmationMatch,
  isSuspectedTestAccount,
  parseProdSetupArgs,
  willMutateDatabase,
} from "../src/lib/prod-setup";

const SUPERADMIN_DEVICE_NAME = "Oficina del superadministrador";

function printHelp(): void {
  console.log(`Uso: npm run prod:arranque -- <comando> [opciones]

Comandos:
  estado                                             Diagnóstico de solo lectura (por defecto)
  catalogos                                          Crea/completa muelles, horarios, tipos de vehículo, tarifas y parámetros
  superadmin --email <correo> --nombre "<Nombre>"    Crea el SUPERADMIN inicial con contraseña temporal
  aprobar-computadora --email <correo>               Aprueba computadoras pendientes de ese SUPERADMIN activo
  retirar-cuentas-de-prueba [--confirmar]            Lista o desactiva cuentas @pasolanchas.test y cierra sus sesiones

Opciones de seguridad:
  --permitir-local   Permite ejecutar comandos de escritura contra una base local (localhost/5434/5435)
  --si               Omite la confirmación interactiva "SI, <host>" (uso no interactivo)
  --ayuda            Muestra esta ayuda

Ejemplo en PowerShell (borrando DATABASE_URL al terminar):
  $env:DATABASE_URL = 'postgresql://…'; npm run prod:arranque -- estado; Remove-Item Env:DATABASE_URL`);
}

function listLocalMigrationDirs(): string[] {
  const migrationsPath = resolve(process.cwd(), "prisma", "migrations");
  try {
    return readdirSync(migrationsPath, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
  } catch {
    return [];
  }
}

async function confirmHostWrite(host: string, skipPrompt: boolean): Promise<boolean> {
  if (skipPrompt) return true;
  const expected = expectedConfirmationPhrase(host);
  console.log(`\nHost de destino: ${host}`);
  const rl = createInterface({ input, output });
  try {
    const answer = await rl.question(`Escribe exactamente "${expected}" para continuar: `);
    if (!isConfirmationMatch(answer, host)) {
      console.log("Confirmación cancelada. No se realizaron cambios.");
      return false;
    }
    return true;
  } finally {
    rl.close();
  }
}

async function runEstado(prisma: PrismaClient, host: string, port: string, database: string) {
  console.log("=== Estado de la base de datos ===");
  console.log(`Host: ${host}:${port} · Base: ${database}`);

  const localMigrations = listLocalMigrationDirs();
  let migrationsTableMissing = false;
  let migrationRows: AppliedMigrationRow[] = [];

  try {
    migrationRows = await prisma.$queryRaw<AppliedMigrationRow[]>`
      SELECT migration_name, finished_at, rolled_back_at
      FROM "_prisma_migrations"
      ORDER BY started_at ASC
    `;
  } catch {
    migrationsTableMissing = true;
  }

  const migrationStatus = compareMigrations(localMigrations, migrationRows);
  console.log("\nMigraciones:");
  if (migrationsTableMissing) {
    console.log(
      `  La tabla _prisma_migrations no existe aún (${localMigrations.length} migraciones pendientes).`,
    );
  } else {
    console.log(`  Aplicadas: ${migrationStatus.applied.length}`);
    console.log(`  Pendientes: ${migrationStatus.pending.length}`);
    if (migrationStatus.pending.length > 0) {
      for (const name of migrationStatus.pending) console.log(`    - ${name}`);
    }
    if (migrationStatus.failed.length > 0) {
      console.log(`  Con fallo: ${migrationStatus.failed.length}`);
      for (const name of migrationStatus.failed) console.log(`    ! ${name}`);
    }
  }

  if (migrationsTableMissing) {
    console.log("\nSiguientes pasos recomendados:");
    console.log("  1. Aplica las migraciones pendientes: npx prisma migrate deploy");
    console.log("  2. Vuelve a ejecutar `npm run prod:arranque -- estado`.");
    return;
  }

  const [
    users,
    docks,
    vehicleTypesCount,
    activeFaresCount,
    serviceHoursCount,
    vesselsByStatus,
    devicesByStatus,
    superadminDevices,
  ] = await Promise.all([
    prisma.user.findMany({
      where: { deletedAt: null },
      select: { email: true, role: true, status: true },
    }),
    prisma.dock.findMany({
      orderBy: { code: "asc" },
      select: { code: true, name: true, latitude: true, longitude: true },
    }),
    prisma.vehicleType.count(),
    prisma.fare.count({ where: { validTo: null } }),
    prisma.serviceHour.count(),
    prisma.vessel.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.authorizedDevice.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.authorizedDevice.findMany({
      where: { requestedBy: { role: "SUPERADMIN", status: "ACTIVE", deletedAt: null } },
      select: { status: true },
    }),
  ]);

  const userCounts = new Map<string, number>();
  let activeSuperadminsCount = 0;
  const suspectedTestUsers: Array<{ email: string; role: string; status: string }> = [];

  for (const u of users) {
    const key = `${u.role} / ${u.status}`;
    userCounts.set(key, (userCounts.get(key) ?? 0) + 1);
    if (u.role === "SUPERADMIN" && u.status === "ACTIVE") activeSuperadminsCount++;
    if (isSuspectedTestAccount(u.email)) suspectedTestUsers.push(u);
  }

  console.log(`\nUsuarios activos/registrados (sin eliminados): ${users.length}`);
  if (userCounts.size === 0) {
    console.log("  (ninguno)");
  } else {
    for (const [key, count] of [...userCounts.entries()].sort()) {
      console.log(`  - ${key}: ${count}`);
    }
  }

  console.log(`\nCuentas que parecen de prueba: ${suspectedTestUsers.length}`);
  for (const u of suspectedTestUsers) {
    console.log(`  - ${u.email} (${u.role}, ${u.status})`);
  }

  console.log(`\nMuelles: ${docks.length}`);
  for (const d of docks) {
    console.log(`  - ${d.code} · ${d.name} (${d.latitude.toString()}, ${d.longitude.toString()})`);
  }

  console.log("\nCatálogos y operación:");
  console.log(`  - Tipos de vehículo: ${vehicleTypesCount}`);
  console.log(`  - Tarifas vigentes: ${activeFaresCount}`);
  console.log(`  - Horarios de servicio: ${serviceHoursCount}`);

  const totalVessels = vesselsByStatus.reduce((acc, row) => acc + row._count._all, 0);
  console.log(`  - Embarcaciones: ${totalVessels}`);
  for (const row of vesselsByStatus) {
    console.log(`      ${row.status}: ${row._count._all}`);
  }

  const totalDevices = devicesByStatus.reduce((acc, row) => acc + row._count._all, 0);
  console.log(`  - Computadoras autorizadas: ${totalDevices}`);
  for (const row of devicesByStatus) {
    console.log(`      ${row.status}: ${row._count._all}`);
  }

  const approvedSuperadminDevicesCount = superadminDevices.filter(
    (d) => d.status === "APPROVED",
  ).length;
  const pendingSuperadminDevicesCount = superadminDevices.filter(
    (d) => d.status === "PENDING",
  ).length;

  const recommendations = buildEstadoRecommendations({
    migrationsTableMissing,
    pendingMigrations: migrationStatus.pending.length,
    failedMigrations: migrationStatus.failed.length,
    docksCount: docks.length,
    vehicleTypesCount,
    activeFaresCount,
    serviceHoursCount,
    activeSuperadminsCount,
    approvedSuperadminDevicesCount,
    pendingSuperadminDevicesCount,
    testAccountsCount: suspectedTestUsers.filter((u) => u.status !== "INACTIVE").length,
  });

  console.log("\nSiguientes pasos recomendados:");
  recommendations.forEach((step, idx) => {
    console.log(`  ${idx + 1}. ${step}`);
  });
}

async function runCatalogos(prisma: PrismaClient) {
  console.log("\nCreando o completando catálogos iniciales…");

  // 1. Muelles
  const docks: Array<{ id: string; code: string }> = [];
  for (const dockData of DOCKS_CATALOG) {
    const dock = await prisma.dock.upsert({
      where: { code: dockData.code },
      update: {},
      create: dockData,
      select: { id: true, code: true },
    });
    docks.push(dock);
  }
  console.log(`  - Muelles verificados: ${docks.map((d) => d.code).join(", ")}`);

  // 2. Horarios de servicio
  let serviceHoursEnsured = 0;
  for (const dock of docks) {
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
      serviceHoursEnsured++;
    }
  }
  console.log(`  - Horarios de servicio verificados: ${serviceHoursEnsured}`);

  // 3. Tipos de vehículo
  const vehicleTypes = new Map<string, number>();
  for (const item of VEHICLE_TYPES_CATALOG) {
    const vt = await prisma.vehicleType.upsert({
      where: { name: item.name },
      update: { space: item.space, requiresPlate: item.requiresPlate },
      create: { name: item.name, space: item.space, requiresPlate: item.requiresPlate },
      select: { id: true, name: true },
    });
    vehicleTypes.set(vt.name, vt.id);
  }
  console.log(`  - Tipos de vehículo verificados: ${vehicleTypes.size}`);

  // 4. Parámetros del sistema (updatedById es opcional)
  const superadmin = await prisma.user.findFirst({
    where: { role: "SUPERADMIN", deletedAt: null },
    orderBy: [{ status: "asc" }, { createdAt: "asc" }],
    select: { id: true },
  });

  for (const [key, value] of Object.entries(DEFAULT_SYSTEM_SETTINGS)) {
    await prisma.systemSetting.upsert({
      where: { key },
      update: {},
      create: { key, value: value as never, updatedById: superadmin?.id ?? null },
    });
  }
  console.log(
    `  - Parámetros del sistema verificados: ${Object.keys(DEFAULT_SYSTEM_SETTINGS).length}`,
  );

  // 5. Tarifas vigentes (nunca pisa tarifas vigentes existentes)
  let faresCreated = 0;
  let faresExisting = 0;
  let missingFaresWithoutCreator = 0;

  for (const fare of DEFAULT_FARES_CATALOG) {
    const vehicleTypeId = fare.vehicleTypeName
      ? (vehicleTypes.get(fare.vehicleTypeName) ?? null)
      : null;
    const existing = await prisma.fare.findFirst({
      where: {
        vesselKind: fare.vesselKind,
        category: fare.category,
        vehicleTypeId,
        validTo: null,
      },
      select: { id: true },
    });

    if (existing) {
      faresExisting++;
      continue;
    }

    if (!superadmin) {
      missingFaresWithoutCreator++;
      continue;
    }

    await prisma.fare.create({
      data: {
        vesselKind: fare.vesselKind,
        category: fare.category,
        vehicleTypeId,
        amount: fare.amount,
        createdById: superadmin.id,
      },
    });
    faresCreated++;
  }

  console.log(`  - Tarifas vigentes: ${faresExisting} ya existían, ${faresCreated} creadas.`);
  if (missingFaresWithoutCreator > 0) {
    console.log(
      `\nAviso: faltan ${missingFaresWithoutCreator} tarifas iniciales porque todavía no existe una cuenta SUPERADMIN ` +
        `(la tabla fares requiere created_by). Crea primero el superadministrador con ` +
        '`npm run prod:arranque -- superadmin --email <correo> --nombre "<Nombre>"`' +
        " y vuelve a ejecutar `npm run prod:arranque -- catalogos`.",
    );
  }
}

async function runSuperadmin(prisma: PrismaClient, email: string, fullName: string) {
  const existing = await prisma.user.findUnique({
    where: { email },
    select: { id: true, role: true, status: true, deletedAt: true },
  });

  if (existing) {
    if (existing.role === "SUPERADMIN" && existing.status === "ACTIVE" && !existing.deletedAt) {
      console.log(
        `Ya existe un superadministrador activo con el correo ${email}. No se hicieron cambios.`,
      );
      return;
    }
    console.error(
      `Ya existe una cuenta con el correo ${email} (rol: ${existing.role}, estado: ${existing.status}). ` +
        "Por seguridad no se modificó.",
    );
    process.exitCode = 1;
    return;
  }

  const temporaryPassword = generateTemporaryPassword(randomInt);
  const passwordHash = await argon2PasswordHasher.hash(temporaryPassword);
  const now = new Date();

  const created = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        email,
        fullName,
        role: "SUPERADMIN",
        status: "ACTIVE",
        dockId: null,
        passwordHash,
        emailVerifiedAt: now,
        privacyAcceptedAt: now,
        mustChangePassword: true,
      },
      select: { id: true, email: true, fullName: true },
    });

    await tx.auditLog.create({
      data: {
        userId: user.id,
        action: "PROD_BOOTSTRAP_SUPERADMIN_CREATED",
        entity: "user",
        entityId: user.id,
        details: { email: user.email, via: "prod:arranque" },
      },
    });

    return user;
  });

  console.log("\nSuperadministrador creado correctamente:");
  console.log(`  Correo:              ${created.email}`);
  console.log(`  Nombre:              ${created.fullName}`);
  console.log(`  Contraseña temporal: ${temporaryPassword}`);
  console.log(
    "\nIMPORTANTE: guarda esta contraseña ahora (no volverá a mostrarse). " +
      "Al iniciar sesión por primera vez la app te pedirá cambiarla.",
  );
}

async function runAprobarComputadora(prisma: PrismaClient, email: string) {
  const account = await prisma.user.findUnique({
    where: { email },
    select: { id: true, email: true, role: true, status: true, deletedAt: true },
  });

  const pendingDevices = account
    ? await prisma.authorizedDevice.findMany({
        where: { requestedById: account.id, status: "PENDING" },
        orderBy: { requestedAt: "asc" },
        select: { id: true, requestedAt: true },
      })
    : [];

  const check = evaluateSuperadminDeviceApproval(account, pendingDevices.length);
  if (!check.allowed || !account) {
    console.error(
      check.allowed ? "No existe una cuenta registrada con ese correo." : check.message,
    );
    process.exitCode = 1;
    return;
  }

  const now = new Date();
  await prisma.$transaction(async (tx) => {
    for (const device of pendingDevices) {
      await tx.authorizedDevice.update({
        where: { id: device.id },
        data: {
          status: "APPROVED",
          name: SUPERADMIN_DEVICE_NAME,
          dockId: null,
          approvedById: account.id,
          approvedAt: now,
        },
      });
      await tx.auditLog.create({
        data: {
          userId: account.id,
          deviceId: device.id,
          action: "PROD_BOOTSTRAP_DEVICE_APPROVED",
          entity: "authorized_device",
          entityId: device.id,
          details: {
            name: SUPERADMIN_DEVICE_NAME,
            dockId: null,
            via: "prod:arranque",
          },
        },
      });
    }
  });

  console.log(
    `\nComputadoras aprobadas para ${account.email}: ${pendingDevices.length} ("${SUPERADMIN_DEVICE_NAME}").`,
  );
  console.log("Ya puedes volver al navegador e iniciar sesión en la URL de producción.");
}

async function runRetirarCuentasDePrueba(prisma: PrismaClient, confirm: boolean) {
  const accounts = await prisma.user.findMany({
    where: {
      email: { endsWith: "@pasolanchas.test", mode: "insensitive" },
      deletedAt: null,
      status: { not: "INACTIVE" },
    },
    orderBy: { email: "asc" },
    select: { id: true, email: true, role: true, status: true },
  });

  if (accounts.length === 0) {
    console.log("No hay cuentas activas @pasolanchas.test en esta base.");
    return;
  }

  console.log(`\nCuentas @pasolanchas.test encontradas (${accounts.length}):`);
  for (const acc of accounts) {
    console.log(`  - ${acc.email} (${acc.role}, ${acc.status})`);
  }

  if (!confirm) {
    console.log(
      "\nModo solo lectura: no se cambió nada. Para desactivar estas cuentas y cerrar sus sesiones, ejecuta:",
    );
    console.log("  npm run prod:arranque -- retirar-cuentas-de-prueba --confirmar");
    return;
  }

  const ids = accounts.map((a) => a.id);
  const emails = accounts.map((a) => a.email);

  const { deactivatedCount, closedSessions } = await prisma.$transaction(async (tx) => {
    const updated = await tx.user.updateMany({
      where: { id: { in: ids } },
      data: { status: "INACTIVE" },
    });
    const deletedSessions = await tx.session.deleteMany({
      where: { userId: { in: ids } },
    });
    await tx.auditLog.create({
      data: {
        userId: null,
        action: "PROD_BOOTSTRAP_TEST_ACCOUNTS_DEACTIVATED",
        entity: "user",
        details: {
          count: updated.count,
          closedSessions: deletedSessions.count,
          emails,
          via: "prod:arranque",
        },
      },
    });
    return { deactivatedCount: updated.count, closedSessions: deletedSessions.count };
  });

  console.log(
    `\nCuentas @pasolanchas.test desactivadas: ${deactivatedCount}. Sesiones cerradas: ${closedSessions}.`,
  );
}

async function main() {
  const parsedArgs = parseProdSetupArgs(process.argv.slice(2));
  if (!parsedArgs.ok) {
    console.error(`Error: ${parsedArgs.error}`);
    console.error("Usa `npm run prod:arranque -- --ayuda` para ver los comandos disponibles.");
    process.exitCode = 1;
    return;
  }

  const { command } = parsedArgs;
  if (command.name === "ayuda") {
    printHelp();
    return;
  }

  const inspected = inspectDatabaseUrl(process.env.DATABASE_URL);
  if (!inspected.ok) {
    console.error(`Error: ${inspected.error}`);
    process.exitCode = 1;
    return;
  }

  const { target } = inspected;
  const localGuard = checkLocalDatabaseGuard(command, target);
  if (!localGuard.allowed) {
    console.error(localGuard.message);
    process.exitCode = 1;
    return;
  }

  if (willMutateDatabase(command)) {
    const confirmed = await confirmHostWrite(target.host, command.yes);
    if (!confirmed) return;
  }

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  });

  try {
    switch (command.name) {
      case "estado":
        await runEstado(prisma, target.host, target.port, target.database);
        break;
      case "catalogos":
        await runCatalogos(prisma);
        break;
      case "superadmin":
        await runSuperadmin(prisma, command.email, command.fullName);
        break;
      case "aprobar-computadora":
        await runAprobarComputadora(prisma, command.email);
        break;
      case "retirar-cuentas-de-prueba":
        await runRetirarCuentasDePrueba(prisma, command.confirm);
        break;
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error("Error durante el arranque de producción:", (error as Error).message);
  process.exitCode = 1;
});
