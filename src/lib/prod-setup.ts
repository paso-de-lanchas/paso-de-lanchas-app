import { z } from "zod";

import { emailSchema } from "@/application/auth/password-schema";
import { normalizeEmail } from "@/domain/auth/email";
import type { Role } from "@/domain/auth/roles";

/**
 * Reglas puras del script de arranque seguro de producción (`scripts/prod-setup.ts`).
 * Separadas para probarlas con Vitest sin tocar la base de datos ni la consola.
 */

export const PROD_SETUP_COMMANDS = [
  "estado",
  "catalogos",
  "superadmin",
  "aprobar-computadora",
  "retirar-cuentas-de-prueba",
] as const;

export type ProdSetupCommandName = (typeof PROD_SETUP_COMMANDS)[number];

export interface BaseProdSetupFlags {
  allowLocal: boolean;
  yes: boolean;
}

export type ParsedProdSetupCommand =
  | ({ name: "estado" } & BaseProdSetupFlags)
  | ({ name: "catalogos" } & BaseProdSetupFlags)
  | ({ name: "superadmin"; email: string; fullName: string } & BaseProdSetupFlags)
  | ({ name: "aprobar-computadora"; email: string } & BaseProdSetupFlags)
  | ({ name: "retirar-cuentas-de-prueba"; confirm: boolean } & BaseProdSetupFlags)
  | { name: "ayuda" };

export type ParseArgsResult =
  { ok: true; command: ParsedProdSetupCommand } | { ok: false; error: string };

const fullNameSchema = z
  .string()
  .trim()
  .min(3, "Escribe el nombre completo (mínimo 3 caracteres).")
  .max(120, "El nombre es demasiado largo (máximo 120 caracteres).");

const LOCAL_DB_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "db"]);
const LOCAL_DB_PORTS = new Set(["5434", "5435"]);

export interface DatabaseTarget {
  host: string;
  port: string;
  database: string;
  isLocal: boolean;
}

export type InspectDatabaseUrlResult =
  { ok: true; target: DatabaseTarget } | { ok: false; error: string };

/**
 * Analiza `DATABASE_URL` sin exponer nunca credenciales ni la cadena completa.
 */
export function inspectDatabaseUrl(rawUrl: string | undefined): InspectDatabaseUrlResult {
  const value = rawUrl?.trim();
  if (!value) {
    return {
      ok: false,
      error:
        "Falta DATABASE_URL en el entorno del proceso (este script NO lee .env.local por seguridad). " +
        "En PowerShell define `$env:DATABASE_URL = 'postgresql://…'`, ejecuta el comando y al terminar corre `Remove-Item Env:DATABASE_URL`.",
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return { ok: false, error: "DATABASE_URL no es una URL válida de PostgreSQL." };
  }

  if (parsed.protocol !== "postgresql:" && parsed.protocol !== "postgres:") {
    return {
      ok: false,
      error: "DATABASE_URL debe comenzar con `postgresql://` o `postgres://`.",
    };
  }

  const host = parsed.hostname.toLowerCase();
  if (!host) {
    return { ok: false, error: "DATABASE_URL no contiene un host válido." };
  }

  const port = parsed.port || "5432";
  const database = parsed.pathname.replace(/^\//, "") || "(sin nombre)";
  const isLocal = LOCAL_DB_HOSTS.has(host) || LOCAL_DB_PORTS.has(port);

  return { ok: true, target: { host, port, database, isLocal } };
}

/** Comandos b–e pueden modificar datos y exigen `--permitir-local` contra bases locales. */
export function isWriteCommand(command: ParsedProdSetupCommand): boolean {
  return command.name !== "estado" && command.name !== "ayuda";
}

/** Indica si el comando realmente escribirá en la base (p. ej. `retirar-cuentas-de-prueba` sin `--confirmar` solo lista). */
export function willMutateDatabase(command: ParsedProdSetupCommand): boolean {
  if (command.name === "estado" || command.name === "ayuda") return false;
  if (command.name === "retirar-cuentas-de-prueba") return command.confirm;
  return true;
}

/** Verifica si se permite correr el comando contra la base indicada. */
export function checkLocalDatabaseGuard(
  command: ParsedProdSetupCommand,
  target: DatabaseTarget,
): { allowed: true } | { allowed: false; message: string } {
  const allowLocal = "allowLocal" in command && command.allowLocal;
  if (!isWriteCommand(command) || !target.isLocal || allowLocal) {
    return { allowed: true };
  }
  return {
    allowed: false,
    message:
      `Aviso: DATABASE_URL apunta a una base local (${target.host}:${target.port}). ` +
      `Para evitar cambios por error en la base equivocada, agrega --permitir-local si realmente deseas probar "${command.name}" en local.`,
  };
}

export function expectedConfirmationPhrase(host: string): string {
  return `SI, ${host}`;
}

export function isConfirmationMatch(input: string, host: string): boolean {
  return input.trim() === expectedConfirmationPhrase(host);
}

/** Parsea los argumentos de CLI (p. ej. `process.argv.slice(2)`). */
export function parseProdSetupArgs(argv: readonly string[]): ParseArgsResult {
  const args = [...argv];
  if (args.includes("--ayuda") || args.includes("--help") || args.includes("-h")) {
    return { ok: true, command: { name: "ayuda" } };
  }

  let commandName: ProdSetupCommandName = "estado";
  let startIndex = 0;

  if (args.length > 0 && !args[0].startsWith("-")) {
    const candidate = args[0];
    if (!(PROD_SETUP_COMMANDS as readonly string[]).includes(candidate)) {
      return {
        ok: false,
        error: `Comando desconocido: "${candidate}". Comandos válidos: ${PROD_SETUP_COMMANDS.join(", ")}.`,
      };
    }
    commandName = candidate as ProdSetupCommandName;
    startIndex = 1;
  }

  let allowLocal = false;
  let yes = false;
  let confirm = false;
  let rawEmail: string | undefined;
  let rawName: string | undefined;

  for (let i = startIndex; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--permitir-local") {
      allowLocal = true;
    } else if (arg === "--si") {
      yes = true;
    } else if (arg === "--confirmar") {
      confirm = true;
    } else if (arg === "--email") {
      rawEmail = args[++i];
      if (rawEmail === undefined) {
        return { ok: false, error: "Falta el valor después de --email." };
      }
    } else if (arg.startsWith("--email=")) {
      rawEmail = arg.slice("--email=".length);
    } else if (arg === "--nombre") {
      rawName = args[++i];
      if (rawName === undefined) {
        return { ok: false, error: "Falta el valor después de --nombre." };
      }
    } else if (arg.startsWith("--nombre=")) {
      rawName = arg.slice("--nombre=".length);
    } else {
      return { ok: false, error: `Opción desconocida: "${arg}".` };
    }
  }

  const flags: BaseProdSetupFlags = { allowLocal, yes };

  if (commandName === "estado") {
    return { ok: true, command: { name: "estado", ...flags } };
  }

  if (commandName === "catalogos") {
    return { ok: true, command: { name: "catalogos", ...flags } };
  }

  if (commandName === "retirar-cuentas-de-prueba") {
    return { ok: true, command: { name: "retirar-cuentas-de-prueba", confirm, ...flags } };
  }

  if (commandName === "superadmin") {
    const emailResult = emailSchema.safeParse(rawEmail ?? "");
    if (!emailResult.success) {
      return {
        ok: false,
        error: `Correo inválido para --email: ${emailResult.error.issues[0]?.message ?? "escribe un correo válido."}`,
      };
    }
    const nameResult = fullNameSchema.safeParse(rawName ?? "");
    if (!nameResult.success) {
      return {
        ok: false,
        error: `Nombre inválido para --nombre: ${nameResult.error.issues[0]?.message ?? "escribe el nombre completo."}`,
      };
    }
    return {
      ok: true,
      command: {
        name: "superadmin",
        email: emailResult.data,
        fullName: nameResult.data,
        ...flags,
      },
    };
  }

  // aprobar-computadora
  const emailResult = emailSchema.safeParse(rawEmail ?? "");
  if (!emailResult.success) {
    return {
      ok: false,
      error: `Correo inválido para --email: ${emailResult.error.issues[0]?.message ?? "escribe un correo válido."}`,
    };
  }
  return {
    ok: true,
    command: {
      name: "aprobar-computadora",
      email: emailResult.data,
      ...flags,
    },
  };
}

export interface DeviceApprovalCandidate {
  role: Role;
  status: "PENDING_VERIFICATION" | "ACTIVE" | "BLOCKED" | "INACTIVE";
  deletedAt: Date | null;
}

export type DeviceApprovalEligibility =
  | { allowed: true }
  | {
      allowed: false;
      reason:
        | "ACCOUNT_NOT_FOUND"
        | "ACCOUNT_DELETED"
        | "NOT_SUPERADMIN"
        | "NOT_ACTIVE"
        | "NO_PENDING_DEVICES";
      message: string;
    };

/**
 * Regla de negocio de `aprobar-computadora`: solo aprueba solicitudes pendientes de una
 * cuenta SUPERADMIN ACTIVA. Nunca aprueba computadoras de administradores ni de otros roles.
 */
export function evaluateSuperadminDeviceApproval(
  account: DeviceApprovalCandidate | null,
  pendingDevicesCount: number,
): DeviceApprovalEligibility {
  if (!account) {
    return {
      allowed: false,
      reason: "ACCOUNT_NOT_FOUND",
      message: "No existe una cuenta registrada con ese correo.",
    };
  }
  if (account.deletedAt !== null) {
    return {
      allowed: false,
      reason: "ACCOUNT_DELETED",
      message: "La cuenta está eliminada y no puede aprobar computadoras.",
    };
  }
  if (account.role !== "SUPERADMIN") {
    return {
      allowed: false,
      reason: "NOT_SUPERADMIN",
      message:
        "Este comando solo aprueba computadoras de una cuenta SUPERADMIN. " +
        "Las computadoras de administradores se aprueban desde /superadmin/computadoras.",
    };
  }
  if (account.status !== "ACTIVE") {
    return {
      allowed: false,
      reason: "NOT_ACTIVE",
      message: `La cuenta SUPERADMIN no está activa (estado actual: ${account.status}).`,
    };
  }
  if (pendingDevicesCount <= 0) {
    return {
      allowed: false,
      reason: "NO_PENDING_DEVICES",
      message:
        "No hay computadoras pendientes para esta cuenta. Primero intenta iniciar sesión en la " +
        "URL de producción desde tu navegador para crear la solicitud, y luego vuelve a ejecutar este comando.",
    };
  }
  return { allowed: true };
}

/** Correos estrictos del seed local/pruebas que `retirar-cuentas-de-prueba` desactiva. */
export function isSeedTestEmail(email: string): boolean {
  return normalizeEmail(email).endsWith("@pasolanchas.test");
}

/** Detección amplia para el reporte `estado` (seed o pruebas e2e). */
export function isSuspectedTestAccount(email: string): boolean {
  const normalized = normalizeEmail(email);
  return (
    normalized.endsWith("@pasolanchas.test") ||
    normalized.endsWith("@example.com") ||
    normalized.startsWith("e2e.") ||
    normalized.includes("+e2e")
  );
}

export interface AppliedMigrationRow {
  migration_name: string;
  finished_at: Date | null;
  rolled_back_at: Date | null;
}

export interface MigrationComparison {
  applied: string[];
  pending: string[];
  failed: string[];
}

/** Compara las carpetas locales de `prisma/migrations` contra `_prisma_migrations`. */
export function compareMigrations(
  localMigrationDirs: readonly string[],
  rows: readonly AppliedMigrationRow[],
): MigrationComparison {
  const appliedSet = new Set<string>();
  const failedSet = new Set<string>();

  for (const row of rows) {
    if (row.rolled_back_at) continue;
    if (row.finished_at) {
      appliedSet.add(row.migration_name);
    } else {
      failedSet.add(row.migration_name);
    }
  }

  const sortedLocal = [...localMigrationDirs].sort();
  const applied = sortedLocal.filter((name) => appliedSet.has(name));
  const pending = sortedLocal.filter((name) => !appliedSet.has(name) && !failedSet.has(name));
  const failed = [...failedSet].sort();

  return { applied, pending, failed };
}

export interface EstadoSummaryForRecommendations {
  migrationsTableMissing: boolean;
  pendingMigrations: number;
  failedMigrations: number;
  docksCount: number;
  vehicleTypesCount: number;
  activeFaresCount: number;
  serviceHoursCount: number;
  activeSuperadminsCount: number;
  approvedSuperadminDevicesCount: number;
  pendingSuperadminDevicesCount: number;
  testAccountsCount: number;
}

/** Genera recomendaciones ordenadas al final de `npm run prod:arranque -- estado`. */
export function buildEstadoRecommendations(summary: EstadoSummaryForRecommendations): string[] {
  const steps: string[] = [];

  if (summary.migrationsTableMissing || summary.pendingMigrations > 0) {
    steps.push("Aplica las migraciones pendientes: npx prisma migrate deploy");
  }
  if (summary.failedMigrations > 0) {
    steps.push(
      "Hay migraciones con fallo en _prisma_migrations; revisa `npx prisma migrate status` antes de continuar.",
    );
  }
  if (
    summary.docksCount < 2 ||
    summary.vehicleTypesCount === 0 ||
    summary.serviceHoursCount === 0 ||
    summary.activeFaresCount === 0
  ) {
    steps.push("Carga o completa los catálogos iniciales: npm run prod:arranque -- catalogos");
  }
  if (summary.activeSuperadminsCount === 0) {
    steps.push(
      'Crea la cuenta SUPERADMIN real: npm run prod:arranque -- superadmin --email <correo> --nombre "<Nombre completo>"',
    );
  } else if (summary.approvedSuperadminDevicesCount === 0) {
    if (summary.pendingSuperadminDevicesCount > 0) {
      steps.push(
        "Aprueba la computadora pendiente del superadmin: npm run prod:arranque -- aprobar-computadora --email <correo>",
      );
    } else {
      steps.push(
        "Intenta iniciar sesión en la URL de producción como SUPERADMIN para generar la solicitud de computadora y luego corre `aprobar-computadora`.",
      );
    }
  }
  if (summary.testAccountsCount > 0) {
    steps.push(
      "Revisa y desactiva cuentas de prueba (@pasolanchas.test): npm run prod:arranque -- retirar-cuentas-de-prueba",
    );
  }
  if (steps.length === 0) {
    steps.push(
      "La base está lista para operar. Si aún no pruebas el correo real, configura Brevo y corre `npm run correo:prueba -- <tu-correo>`.",
    );
  }

  return steps;
}
