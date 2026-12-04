import { describe, expect, it } from "vitest";

import {
  buildEstadoRecommendations,
  checkLocalDatabaseGuard,
  compareMigrations,
  evaluateSuperadminDeviceApproval,
  expectedConfirmationPhrase,
  inspectDatabaseUrl,
  isConfirmationMatch,
  isSeedTestEmail,
  isSuspectedTestAccount,
  parseProdSetupArgs,
  willMutateDatabase,
} from "./prod-setup";

describe("parseProdSetupArgs", () => {
  it("usa `estado` por defecto cuando no se pasa comando", () => {
    expect(parseProdSetupArgs([])).toEqual({
      ok: true,
      command: { name: "estado", allowLocal: false, yes: false },
    });
  });

  it("parsea `catalogos` con banderas globales", () => {
    expect(parseProdSetupArgs(["catalogos", "--permitir-local", "--si"])).toEqual({
      ok: true,
      command: { name: "catalogos", allowLocal: true, yes: true },
    });
  });

  it("valida correo y nombre en `superadmin` y normaliza el correo", () => {
    expect(
      parseProdSetupArgs([
        "superadmin",
        "--email",
        "  Omar@PasoLanchas.MX ",
        "--nombre",
        "  Omar Morales  ",
      ]),
    ).toEqual({
      ok: true,
      command: {
        name: "superadmin",
        email: "omar@pasolanchas.mx",
        fullName: "Omar Morales",
        allowLocal: false,
        yes: false,
      },
    });

    expect(parseProdSetupArgs(["superadmin", "--email=mal-correo", "--nombre=Omar"])).toMatchObject(
      { ok: false },
    );
    expect(
      parseProdSetupArgs(["superadmin", "--email=omar@ejemplo.mx", "--nombre=Om"]),
    ).toMatchObject({ ok: false });
  });

  it("valida correo en `aprobar-computadora`", () => {
    expect(parseProdSetupArgs(["aprobar-computadora", "--email=admin@ejemplo.mx"])).toEqual({
      ok: true,
      command: {
        name: "aprobar-computadora",
        email: "admin@ejemplo.mx",
        allowLocal: false,
        yes: false,
      },
    });
    expect(parseProdSetupArgs(["aprobar-computadora"])).toMatchObject({ ok: false });
  });

  it("distingue modo solo lectura y modo confirmación en `retirar-cuentas-de-prueba`", () => {
    const dryRun = parseProdSetupArgs(["retirar-cuentas-de-prueba"]);
    expect(dryRun).toEqual({
      ok: true,
      command: {
        name: "retirar-cuentas-de-prueba",
        confirm: false,
        allowLocal: false,
        yes: false,
      },
    });
    if (dryRun.ok) expect(willMutateDatabase(dryRun.command)).toBe(false);

    const confirmed = parseProdSetupArgs(["retirar-cuentas-de-prueba", "--confirmar"]);
    expect(confirmed).toEqual({
      ok: true,
      command: {
        name: "retirar-cuentas-de-prueba",
        confirm: true,
        allowLocal: false,
        yes: false,
      },
    });
    if (confirmed.ok) expect(willMutateDatabase(confirmed.command)).toBe(true);
  });

  it("rechaza comandos y opciones desconocidas", () => {
    expect(parseProdSetupArgs(["borrar-todo"])).toMatchObject({ ok: false });
    expect(parseProdSetupArgs(["estado", "--forzar"])).toMatchObject({ ok: false });
  });
});

describe("inspectDatabaseUrl y protección de base local", () => {
  it("exige DATABASE_URL válida y detecta bases locales por host o puerto", () => {
    expect(inspectDatabaseUrl(undefined)).toMatchObject({ ok: false });
    expect(inspectDatabaseUrl("http://localhost:5434/db")).toMatchObject({ ok: false });

    const localHost = inspectDatabaseUrl("postgresql://paso:secreto@localhost:5434/paso_lanchas");
    expect(localHost).toEqual({
      ok: true,
      target: { host: "localhost", port: "5434", database: "paso_lanchas", isLocal: true },
    });

    const localPort = inspectDatabaseUrl("postgresql://paso:secreto@mi-pc.lan:5435/test");
    expect(localPort).toEqual({
      ok: true,
      target: { host: "mi-pc.lan", port: "5435", database: "test", isLocal: true },
    });

    const neon = inspectDatabaseUrl(
      "postgresql://neondb_owner:clave@ep-cool-river-1234.us-east-1.aws.neon.tech/neondb?sslmode=require",
    );
    expect(neon).toEqual({
      ok: true,
      target: {
        host: "ep-cool-river-1234.us-east-1.aws.neon.tech",
        port: "5432",
        database: "neondb",
        isLocal: false,
      },
    });
  });

  it("bloquea comandos de escritura contra base local sin --permitir-local", () => {
    const localTarget = {
      host: "localhost",
      port: "5434",
      database: "paso_lanchas",
      isLocal: true,
    };

    expect(
      checkLocalDatabaseGuard({ name: "estado", allowLocal: false, yes: false }, localTarget),
    ).toEqual({ allowed: true });

    expect(
      checkLocalDatabaseGuard({ name: "catalogos", allowLocal: false, yes: false }, localTarget),
    ).toMatchObject({ allowed: false });

    expect(
      checkLocalDatabaseGuard({ name: "catalogos", allowLocal: true, yes: false }, localTarget),
    ).toEqual({ allowed: true });
  });

  it("verifica la frase exacta de confirmación por host", () => {
    expect(expectedConfirmationPhrase("ep-123.neon.tech")).toBe("SI, ep-123.neon.tech");
    expect(isConfirmationMatch("SI, ep-123.neon.tech", "ep-123.neon.tech")).toBe(true);
    expect(isConfirmationMatch("  SI, ep-123.neon.tech  ", "ep-123.neon.tech")).toBe(true);
    expect(isConfirmationMatch("si, ep-123.neon.tech", "ep-123.neon.tech")).toBe(false);
    expect(isConfirmationMatch("SI, otro-host", "ep-123.neon.tech")).toBe(false);
  });
});

describe("evaluateSuperadminDeviceApproval", () => {
  it("solo permite aprobar computadoras pendientes de un SUPERADMIN ACTIVO", () => {
    expect(
      evaluateSuperadminDeviceApproval(
        { role: "SUPERADMIN", status: "ACTIVE", deletedAt: null },
        1,
      ),
    ).toEqual({ allowed: true });

    expect(evaluateSuperadminDeviceApproval(null, 1)).toMatchObject({
      allowed: false,
      reason: "ACCOUNT_NOT_FOUND",
    });

    expect(
      evaluateSuperadminDeviceApproval({ role: "ADMIN", status: "ACTIVE", deletedAt: null }, 1),
    ).toMatchObject({
      allowed: false,
      reason: "NOT_SUPERADMIN",
    });

    expect(
      evaluateSuperadminDeviceApproval({ role: "DRIVER", status: "ACTIVE", deletedAt: null }, 1),
    ).toMatchObject({
      allowed: false,
      reason: "NOT_SUPERADMIN",
    });

    expect(
      evaluateSuperadminDeviceApproval(
        { role: "SUPERADMIN", status: "INACTIVE", deletedAt: null },
        1,
      ),
    ).toMatchObject({
      allowed: false,
      reason: "NOT_ACTIVE",
    });

    expect(
      evaluateSuperadminDeviceApproval(
        { role: "SUPERADMIN", status: "ACTIVE", deletedAt: new Date() },
        1,
      ),
    ).toMatchObject({
      allowed: false,
      reason: "ACCOUNT_DELETED",
    });

    expect(
      evaluateSuperadminDeviceApproval(
        { role: "SUPERADMIN", status: "ACTIVE", deletedAt: null },
        0,
      ),
    ).toMatchObject({
      allowed: false,
      reason: "NO_PENDING_DEVICES",
    });
  });
});

describe("cuentas de prueba, migraciones y recomendaciones", () => {
  it("identifica cuentas @pasolanchas.test y sospechosas de prueba", () => {
    expect(isSeedTestEmail("admin.coa@pasolanchas.test")).toBe(true);
    expect(isSeedTestEmail("omar@empresa.mx")).toBe(false);
    expect(isSuspectedTestAccount("e2e.pasajero@ejemplo.mx")).toBe(true);
    expect(isSuspectedTestAccount("pasajero@pasolanchas.test")).toBe(true);
    expect(isSuspectedTestAccount("omar@gmail.com")).toBe(false);
  });

  it("compara migraciones locales contra las aplicadas en _prisma_migrations", () => {
    const result = compareMigrations(
      ["20261117_init", "20261202_iconos", "20261203_caja"],
      [
        { migration_name: "20261117_init", finished_at: new Date(), rolled_back_at: null },
        { migration_name: "20261202_iconos", finished_at: null, rolled_back_at: null },
      ],
    );
    expect(result).toEqual({
      applied: ["20261117_init"],
      pending: ["20261203_caja"],
      failed: ["20261202_iconos"],
    });
  });

  it("recomienda los siguientes pasos según el estado de la base", () => {
    const emptySteps = buildEstadoRecommendations({
      migrationsTableMissing: true,
      pendingMigrations: 3,
      failedMigrations: 0,
      docksCount: 0,
      vehicleTypesCount: 0,
      activeFaresCount: 0,
      serviceHoursCount: 0,
      activeSuperadminsCount: 0,
      approvedSuperadminDevicesCount: 0,
      pendingSuperadminDevicesCount: 0,
      testAccountsCount: 0,
    });
    expect(emptySteps.join("\n")).toContain("prisma migrate deploy");
    expect(emptySteps.join("\n")).toContain("catalogos");
    expect(emptySteps.join("\n")).toContain("superadmin");

    const readySteps = buildEstadoRecommendations({
      migrationsTableMissing: false,
      pendingMigrations: 0,
      failedMigrations: 0,
      docksCount: 2,
      vehicleTypesCount: 4,
      activeFaresCount: 7,
      serviceHoursCount: 14,
      activeSuperadminsCount: 1,
      approvedSuperadminDevicesCount: 1,
      pendingSuperadminDevicesCount: 0,
      testAccountsCount: 0,
    });
    expect(readySteps).toHaveLength(1);
    expect(readySteps[0]).toContain("correo:prueba");
  });
});
