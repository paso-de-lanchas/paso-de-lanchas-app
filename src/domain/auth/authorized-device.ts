import type { Role } from "./roles";
import { areasCompatible, type StaffArea } from "./staff-area";

/**
 * Computadoras autorizadas (RF-011): el administrador y el superadministrador solo inician
 * sesión desde una computadora aprobada por el superadministrador. El administrador, además,
 * solo desde una computadora de su muelle y de un área compatible. El chofer usa su celular y no lo necesita.
 */
export type DeviceStatus = "PENDING" | "APPROVED" | "REVOKED";

export function requiresAuthorizedDevice(role: Role): boolean {
  return role === "ADMIN" || role === "SUPERADMIN";
}

export type DeviceCheck =
  | "ALLOWED"
  | "UNKNOWN"
  | "PENDING"
  | "REVOKED"
  | "WRONG_DOCK"
  | "WRONG_AREA";

export function checkDevice(
  user: { role: Role; dockId: string | null; vesselScope?: StaffArea },
  device: { status: DeviceStatus; dockId: string | null; vesselScope?: StaffArea } | null,
): DeviceCheck {
  if (!requiresAuthorizedDevice(user.role)) return "ALLOWED";
  if (!device) return "UNKNOWN";
  if (device.status === "PENDING") return "PENDING";
  if (device.status === "REVOKED") return "REVOKED";
  if (user.role === "ADMIN" && device.dockId !== user.dockId) return "WRONG_DOCK";
  if (
    user.role === "ADMIN" &&
    !areasCompatible(user.vesselScope ?? null, device.vesselScope ?? null)
  ) {
    return "WRONG_AREA";
  }
  return "ALLOWED";
}

/** Nombre visible de la computadora (`authorized_devices.name`). */
export const DEVICE_NAME_MAX_LENGTH = 60;

export const DEVICE_STATUSES: readonly DeviceStatus[] = ["PENDING", "APPROVED", "REVOKED"];

/** Solo se aprueba una solicitud pendiente (RF-121). */
export function canApproveDevice(status: DeviceStatus): boolean {
  return status === "PENDING";
}

/** Se revoca una solicitud pendiente (rechazarla) o una computadora aprobada (RF-121). */
export function canRevokeDevice(status: DeviceStatus): boolean {
  return status === "PENDING" || status === "APPROVED";
}

/**
 * Muelle con el que se aprueba la computadora. La de un administrador debe ser **de su
 * muelle** (si no, `checkDevice` lo rechazaría por WRONG_DOCK al entrar); la del
 * superadministrador puede ser de cualquier muelle o de oficina (sin muelle).
 */
export function isValidDeviceDock(
  requester: { role: Role; dockId: string | null },
  dockId: string | null,
): boolean {
  if (requester.role !== "ADMIN") return true;
  return dockId !== null && dockId === requester.dockId;
}

/**
 * Resume un encabezado `User-Agent` en una etiqueta breve y segura (sin versiones exactas ni
 * huellas digitales) para ayudar al superadministrador a reconocer la computadora que pide acceso.
 */
export function summarizeUserAgent(rawUa: string | null | undefined): string | null {
  if (!rawUa) return null;
  const ua = rawUa.trim();
  if (!ua) return null;

  let browser = "Navegador web";
  if (/Edg\//i.test(ua)) browser = "Edge";
  else if (/OPR\/|Opera/i.test(ua)) browser = "Opera";
  else if (/Firefox\//i.test(ua)) browser = "Firefox";
  else if (/Chrome\/|CriOS\//i.test(ua)) browser = "Chrome";
  else if (/Safari\//i.test(ua)) browser = "Safari";

  let os: string | null = null;
  if (/Windows/i.test(ua)) os = "Windows";
  else if (/Android/i.test(ua)) os = "Android";
  else if (/iPhone|iPad|iPod/i.test(ua)) os = "iOS";
  else if (/Mac OS X|Macintosh/i.test(ua)) os = "macOS";
  else if (/CrOS/i.test(ua)) os = "ChromeOS";
  else if (/Linux/i.test(ua)) os = "Linux";

  const label = os ? `${browser} en ${os}` : browser;
  return label.slice(0, 80);
}
