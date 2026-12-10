import type { AuditCategory } from "@/domain/audit/audit-log";
import type {
  AccountStatusCode,
  EffectiveStaffStatus,
  StaffRole,
} from "@/domain/staff/staff-rules";

/** Textos y estilos compartidos de las pantallas del superadministrador. */

export const ROLE_LABEL: Record<StaffRole, string> = {
  ADMIN: "Administrador",
  DRIVER: "Chofer",
};

export const STATUS_LABEL: Record<AccountStatusCode, string> = {
  ACTIVE: "Activa",
  INACTIVE: "Desactivada",
  BLOCKED: "Bloqueada",
  PENDING_VERIFICATION: "Pendiente de primer acceso",
};

export const STATUS_STYLE: Record<AccountStatusCode, string> = {
  ACTIVE: "bg-success-bg text-success-ink",
  INACTIVE: "bg-[#e4ebf0] text-ink",
  BLOCKED: "bg-danger-bg text-danger-ink",
  PENDING_VERIFICATION: "bg-warning-bg text-warning-ink",
};

export const EFFECTIVE_STATUS_LABEL: Record<EffectiveStaffStatus, string> = {
  ACTIVE: "Activa",
  LOCKED: "Bloqueada",
  PENDING_FIRST_ACCESS: "Pendiente de primer acceso",
  INACTIVE: "Desactivada",
};

export const EFFECTIVE_STATUS_STYLE: Record<EffectiveStaffStatus, string> = {
  ACTIVE: "bg-success-bg text-success-ink",
  LOCKED: "bg-danger-bg text-danger-ink",
  PENDING_FIRST_ACCESS: "bg-warning-bg text-warning-ink",
  INACTIVE: "bg-[#e4ebf0] text-ink",
};

export const AUDIT_CATEGORY_STYLE: Record<AuditCategory, string> = {
  ACCESS: "bg-super-soft text-super",
  MONEY: "bg-success-bg text-success-ink",
  OPERATION: "bg-[#e4ebf0] text-brand",
  CONFIG: "bg-warning-bg text-warning-ink",
};

const dateTime = new Intl.DateTimeFormat("es-MX", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "America/Mexico_City",
});

const timeOnly = new Intl.DateTimeFormat("es-MX", {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: "America/Mexico_City",
});

const dateOnly = new Intl.DateTimeFormat("es-MX", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "America/Mexico_City",
});

const dayKeyFormat = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: "America/Mexico_City",
});

/** Fecha y hora en la zona del muelle (Coatzacoalcos y Villa Allende). */
export function formatDateTime(date: Date): string {
  return dateTime.format(date);
}

/**
 * Formato breve tipo prototipo («hoy 06:02», «ayer 18:10» o fecha absoluta después de 2 días)
 * siempre en hora de México.
 */
export function formatRecentDateTime(date: Date, now: Date = new Date()): string {
  const targetDay = dayKeyFormat.format(date);
  const today = dayKeyFormat.format(now);
  if (targetDay === today) return `hoy ${timeOnly.format(date)}`;

  const yesterdayDate = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  if (targetDay === dayKeyFormat.format(yesterdayDate)) {
    return `ayer ${timeOnly.format(date)}`;
  }

  const diffDays = (now.getTime() - date.getTime()) / (24 * 60 * 60 * 1000);
  if (diffDays <= 7) {
    return `${dateOnly.format(date)} ${timeOnly.format(date)}`;
  }
  return dateOnly.format(date);
}
