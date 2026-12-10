/**
 * Reglas para CONSULTAR la bitácora (RF-124). La bitácora es inmutable en la base (RF-123):
 * aquí solo se decide qué se muestra, cómo se categoriza y cómo se filtra.
 */

/** México (hora del centro) no tiene horario de verano desde 2022: siempre UTC-6. */
const MEXICO_UTC_OFFSET_HOURS = 6;

const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Inicio del día `YYYY-MM-DD` en hora de México, como instante UTC. Null si la fecha no existe. */
export function startOfMexicoDay(dateKey: string): Date | null {
  const match = DATE_KEY.exec(dateKey);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day, MEXICO_UTC_OFFSET_HOURS));
  // Rechaza fechas imposibles como 2026-02-31 (Date las "corrige" al mes siguiente).
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}

/**
 * Rango de fechas del filtro, de día completo en hora de México: `desde` incluye todo su día y
 * `hasta` también (el límite es el inicio del día siguiente, exclusivo).
 */
export function mexicoDateRange(
  from: string | undefined,
  to: string | undefined,
): { from?: Date; toExclusive?: Date } {
  const start = from ? startOfMexicoDay(from) : null;
  const endDay = to ? startOfMexicoDay(to) : null;
  const toExclusive = endDay ? new Date(endDay.getTime() + 24 * 60 * 60 * 1000) : null;
  return {
    ...(start ? { from: start } : {}),
    ...(toExclusive ? { toExclusive } : {}),
  };
}

/** Llaves que nunca se muestran aunque alguien las haya guardado por error en el detalle. */
const SENSITIVE_KEY = /pass(word)?|token|secret|hash|totp|cookie|authorization|card|cvv/i;

const REDACTED = "[oculto]";
const MAX_DEPTH = 5;

/** Copia del detalle con los datos sensibles ocultos (en cualquier nivel). */
export function redactAuditDetails(details: unknown, depth = 0): unknown {
  if (details === null || typeof details !== "object") return details;
  if (depth >= MAX_DEPTH) return "[…]";
  if (Array.isArray(details)) return details.map((item) => redactAuditDetails(item, depth + 1));
  return Object.fromEntries(
    Object.entries(details as Record<string, unknown>).map(([key, value]) => [
      key,
      SENSITIVE_KEY.test(key) ? REDACTED : redactAuditDetails(value, depth + 1),
    ]),
  );
}

/** Categorías visibles de la bitácora (chips del prototipo SuperBitacora). */
export const AUDIT_CATEGORIES = ["ACCESS", "MONEY", "OPERATION", "CONFIG"] as const;
export type AuditCategory = (typeof AUDIT_CATEGORIES)[number];

export const AUDIT_CATEGORY_LABELS: Record<AuditCategory, string> = {
  ACCESS: "Accesos",
  MONEY: "Dinero",
  OPERATION: "Operación",
  CONFIG: "Configuración",
};

/** Nombres en español de las acciones que registra el sistema (RF-122). */
export const AUDIT_ACTION_LABELS: Record<string, string> = {
  // Accesos y seguridad
  LOGIN_SUCCEEDED: "Inicio de sesión",
  LOGIN_FAILED: "Inicio de sesión fallido",
  LOGIN_REJECTED_LOCKED: "Inicio rechazado: cuenta bloqueada",
  LOGIN_REJECTED_DEVICE: "Inicio rechazado: computadora no autorizada",
  ACCOUNT_LOCKED: "Cuenta bloqueada",
  LOGOUT: "Cierre de sesión",
  SIGNED_OUT_EVERYWHERE: "Cierre de sesión en todos los dispositivos",
  SESSION_EXPIRED_IDLE: "Sesión cerrada por inactividad",
  USER_REGISTERED: "Registro de pasajero",
  EMAIL_VERIFIED: "Correo confirmado",
  PASSWORD_RESET_REQUESTED: "Pidió recuperar contraseña",
  PASSWORD_RESET: "Contraseña restablecida",
  PASSWORD_CHANGED: "Contraseña cambiada",
  PASSWORD_CHANGE_FAILED: "Cambio de contraseña fallido",
  PASSWORD_CHANGED_EMAIL_FAILED: "No se envió aviso de cambio de contraseña",
  ACCOUNT_CANCELLED: "Cuenta cancelada",
  DEVICE_APPROVAL_REQUESTED: "Solicitud de computadora",
  DEVICE_APPROVED: "Computadora aprobada",
  DEVICE_RENAMED: "Computadora renombrada",
  DEVICE_AREA_CHANGED: "Área de computadora cambiada",
  DEVICE_REVOKED: "Computadora revocada",
  PROD_BOOTSTRAP_DEVICE_APPROVED: "Computadora inicial aprobada",

  // Dinero y caja
  WALLET_TOPUP_CASH: "Recarga en efectivo",
  CASH_SHIFT_CLOSED: "Corte de caja",
  TOPUP_ONLINE_CONFIRMED: "Recarga en línea confirmada",
  WEBHOOK_REJECTED: "Notificación de pago rechazada",
  WALLET_REFUND: "Reembolso al saldo",
  WALLET_BOARDING_REFUND: "Reembolso por abordaje cancelado",
  WALLET_ADJUSTED: "Ajuste de saldo",
  WALLET_FARE_CHARGE: "Cobro del cruce",
  TICKET_OFFICE_SALE: "Venta de boletos en taquilla",
  TICKET_OFFICE_CASH_REFUND: "Devolución en efectivo de taquilla",
  CASH_REFUND_READY: "Devolución en efectivo registrada",

  // Operación de muelles y viajes
  BOARDING_QR: "Abordaje con QR",
  QR_BOARDING_RESERVED_NEXT: "Boletos apartados en siguiente lancha",
  BOARDING_QR_REJECTED: "QR rechazado",
  BOARDING_CANCELLED: "Abordaje cancelado",
  BOARDING_CANCELLED_BY_PASSENGER: "Boleto cancelado por el pasajero",
  DEPARTURE_ENQUEUED: "Embarcación formada en fila",
  DRIVER_DOCK_DECLARED: "Chofer declaró muelle",
  DRIVER_VESSEL_IN_USE: "Chofer tomó embarcación en uso",
  DRIVER_VESSEL_RELEASED: "Chofer dejó de usar embarcación",
  DEPARTURE_ARRIVAL_CONFIRMED: "Llegada confirmada por administrador",
  DEPARTURE_ARRIVAL_REJECTED: "Llegada rechazada por administrador",
  DEPARTURE_BOARDING_STARTED: "Abordaje abierto",
  DEPARTURE_BOARDING_CLOSED: "Abordaje cerrado",
  DEPARTURE_BOARDING_REOPENED: "Abordaje reabierto",
  DEPARTURE_BOARDING_RETURNED_TO_QUEUE: "Abordaje devuelto a la fila",
  DEPARTURE_QUEUE_REORDERED: "Fila reordenada",
  DEPARTURE_CANCELLED: "Cancelación de salida",
  TRIP_START_REQUESTED: "Solicitud de salida del chofer",
  TRIP_START_REQUEST_CANCELLED: "Solicitud de salida cancelada",
  TRIP_START_REJECTED: "Solicitud de salida rechazada",
  SEAT_RELEASE_REQUESTED: "Aviso de asiento libre",
  SEAT_RELEASE_REQUEST_CANCELLED: "Aviso de asiento libre retirado",
  SEAT_RELEASE_CONFIRMED: "Asiento libre confirmado (abordaje reabierto)",
  SEAT_RELEASE_REJECTED: "Aviso de asiento libre rechazado",
  QUEUE_EXIT_REQUESTED: "Solicitud de salir de la fila",
  QUEUE_EXIT_REQUEST_CANCELLED: "Solicitud de salir de la fila cancelada",
  QUEUE_EXIT_CONFIRMED: "Salida de la fila confirmada",
  QUEUE_EXIT_REJECTED: "Solicitud de salir de la fila rechazada",
  TRIP_STARTED: "Inicio de viaje",
  TRIP_FINISHED: "Fin de viaje",
  WAITLIST_ENTRY_ADDED: "Lista de espera",
  ANNOUNCEMENT_PUBLISHED: "Aviso publicado",
  ANNOUNCEMENT_CLOSED: "Aviso finalizado",
  SERVICE_HOURS_UPDATED: "Horario de servicio actualizado",
  SERVICE_OVERRIDE_CREATED: "Suspensión o servicio extraordinario",

  // Configuración y gestión
  STAFF_ACCOUNT_CREATED: "Cuenta de personal creada",
  STAFF_AREA_CHANGED: "Área de administrador cambiada",
  STAFF_ACCOUNT_DEACTIVATED: "Cuenta de personal desactivada",
  STAFF_ACCOUNT_REACTIVATED: "Cuenta de personal reactivada",
  STAFF_ACCOUNT_UNLOCKED: "Cuenta de personal desbloqueada",
  STAFF_PASSWORD_RESET: "Restablecimiento de acceso del personal",
  STAFF_EMAIL_FAILED: "No se envió el correo al personal",
  FARE_UPDATED: "Tarifa cambiada",
  VESSEL_CREATED: "Embarcación registrada",
  VESSEL_UPDATED: "Embarcación editada",
  VESSEL_STATUS_CHANGED: "Estado de embarcación",
  VESSEL_PHOTO_UPDATED: "Foto de embarcación actualizada",
  VESSEL_PHOTO_REMOVED: "Foto de embarcación eliminada",
  DRIVER_UPDATED: "Datos de chofer editados",
  DRIVER_PHOTO_UPDATED: "Foto de chofer actualizada",
  DRIVER_PHOTO_REMOVED: "Foto de chofer eliminada",
  DRIVER_ASSIGNED: "Chofer asignado a embarcación",
  DRIVER_UNASSIGNED: "Chofer retirado de embarcación",
  DISCOUNT_REQUEST_APPROVED: "Descuento aprobado",
  DISCOUNT_REQUEST_REJECTED: "Descuento rechazado",
  DISCOUNT_CREDENTIAL_UPDATED: "Credencial de descuento reemplazada",
  DISCOUNT_REQUEST_WITHDRAWN: "Solicitud de descuento retirada",
  NOTIFICATION_PREFERENCES_UPDATED: "Preferencias de notificaciones",
  PROD_BOOTSTRAP_SUPERADMIN_CREATED: "Superadministrador inicial creado",
  PROD_BOOTSTRAP_TEST_ACCOUNTS_DEACTIVATED: "Cuentas de prueba desactivadas",
  // Nombres reales que escribe el código (antes faltaban y se veían en crudo en la bitácora).
  DRIVER_ASSIGNED_TO_VESSEL: "Chofer asignado a embarcación",
  DRIVER_UNASSIGNED_FROM_VESSEL: "Chofer retirado de embarcación",
  DISCOUNT_APPROVED: "Descuento aprobado",
  DISCOUNT_REJECTED: "Descuento rechazado",
  TRIP_FINISHED_RETURN_QUEUED: "Fin de viaje y salida de regreso",
  INCIDENT_REPORTED: "Incidente registrado",
  SERVICE_SUSPENDED: "Servicio suspendido",
  SERVICE_RESUMED: "Servicio reanudado",
  EXTRA_SERVICE_ENABLED: "Servicio extraordinario activado",
  EXTRA_SERVICE_DISABLED: "Servicio extraordinario desactivado",
  SERVICE_CHANGE_REQUESTED: "Solicitud de cambio de servicio",
  SERVICE_CHANGE_REQUEST_CANCELLED: "Solicitud de cambio de servicio retirada",
  SERVICE_CHANGE_ACCEPTED: "Solicitud de cambio de servicio aceptada",
  SERVICE_CHANGE_REJECTED: "Solicitud de cambio de servicio rechazada",
};

/** Mapa explícito acción → categoría para todas las acciones conocidas del sistema. */
const ACTION_CATEGORY_MAP: Record<string, AuditCategory> = {
  // Accesos
  LOGIN_SUCCEEDED: "ACCESS",
  LOGIN_FAILED: "ACCESS",
  LOGIN_REJECTED_LOCKED: "ACCESS",
  LOGIN_REJECTED_DEVICE: "ACCESS",
  ACCOUNT_LOCKED: "ACCESS",
  LOGOUT: "ACCESS",
  SIGNED_OUT_EVERYWHERE: "ACCESS",
  SESSION_EXPIRED_IDLE: "ACCESS",
  USER_REGISTERED: "ACCESS",
  EMAIL_VERIFIED: "ACCESS",
  PASSWORD_RESET_REQUESTED: "ACCESS",
  PASSWORD_RESET: "ACCESS",
  PASSWORD_CHANGED: "ACCESS",
  PASSWORD_CHANGE_FAILED: "ACCESS",
  PASSWORD_CHANGED_EMAIL_FAILED: "ACCESS",
  ACCOUNT_CANCELLED: "ACCESS",
  DEVICE_APPROVAL_REQUESTED: "ACCESS",
  DEVICE_APPROVED: "ACCESS",
  DEVICE_RENAMED: "ACCESS",
  DEVICE_AREA_CHANGED: "ACCESS",
  DEVICE_REVOKED: "ACCESS",
  PROD_BOOTSTRAP_DEVICE_APPROVED: "ACCESS",

  // Dinero
  WALLET_TOPUP_CASH: "MONEY",
  CASH_SHIFT_CLOSED: "MONEY",
  TOPUP_ONLINE_CONFIRMED: "MONEY",
  WEBHOOK_REJECTED: "MONEY",
  WALLET_REFUND: "MONEY",
  WALLET_BOARDING_REFUND: "MONEY",
  WALLET_ADJUSTED: "MONEY",
  WALLET_FARE_CHARGE: "MONEY",
  TICKET_OFFICE_SALE: "MONEY",
  TICKET_OFFICE_CASH_REFUND: "MONEY",
  CASH_REFUND_READY: "MONEY",

  // Operación
  BOARDING_QR: "OPERATION",
  QR_BOARDING_RESERVED_NEXT: "OPERATION",
  BOARDING_QR_REJECTED: "OPERATION",
  BOARDING_CANCELLED: "OPERATION",
  BOARDING_CANCELLED_BY_PASSENGER: "OPERATION",
  DEPARTURE_ENQUEUED: "OPERATION",
  DRIVER_DOCK_DECLARED: "OPERATION",
  DRIVER_VESSEL_IN_USE: "OPERATION",
  DRIVER_VESSEL_RELEASED: "OPERATION",
  DEPARTURE_ARRIVAL_CONFIRMED: "OPERATION",
  DEPARTURE_ARRIVAL_REJECTED: "OPERATION",
  DEPARTURE_BOARDING_STARTED: "OPERATION",
  DEPARTURE_BOARDING_CLOSED: "OPERATION",
  DEPARTURE_BOARDING_REOPENED: "OPERATION",
  DEPARTURE_BOARDING_RETURNED_TO_QUEUE: "OPERATION",
  DEPARTURE_QUEUE_REORDERED: "OPERATION",
  DEPARTURE_CANCELLED: "OPERATION",
  TRIP_START_REQUESTED: "OPERATION",
  TRIP_START_REQUEST_CANCELLED: "OPERATION",
  TRIP_START_REJECTED: "OPERATION",
  SEAT_RELEASE_REQUESTED: "OPERATION",
  SEAT_RELEASE_REQUEST_CANCELLED: "OPERATION",
  SEAT_RELEASE_CONFIRMED: "OPERATION",
  SEAT_RELEASE_REJECTED: "OPERATION",
  QUEUE_EXIT_REQUESTED: "OPERATION",
  QUEUE_EXIT_REQUEST_CANCELLED: "OPERATION",
  QUEUE_EXIT_CONFIRMED: "OPERATION",
  QUEUE_EXIT_REJECTED: "OPERATION",
  TRIP_STARTED: "OPERATION",
  TRIP_FINISHED: "OPERATION",
  WAITLIST_ENTRY_ADDED: "OPERATION",
  ANNOUNCEMENT_PUBLISHED: "OPERATION",
  ANNOUNCEMENT_CLOSED: "OPERATION",
  SERVICE_HOURS_UPDATED: "OPERATION",
  SERVICE_OVERRIDE_CREATED: "OPERATION",

  // Configuración
  STAFF_ACCOUNT_CREATED: "CONFIG",
  STAFF_AREA_CHANGED: "CONFIG",
  STAFF_ACCOUNT_DEACTIVATED: "CONFIG",
  STAFF_ACCOUNT_REACTIVATED: "CONFIG",
  STAFF_ACCOUNT_UNLOCKED: "CONFIG",
  STAFF_PASSWORD_RESET: "CONFIG",
  STAFF_EMAIL_FAILED: "CONFIG",
  FARE_UPDATED: "CONFIG",
  VESSEL_CREATED: "CONFIG",
  VESSEL_UPDATED: "CONFIG",
  VESSEL_STATUS_CHANGED: "CONFIG",
  VESSEL_PHOTO_UPDATED: "CONFIG",
  VESSEL_PHOTO_REMOVED: "CONFIG",
  DRIVER_UPDATED: "CONFIG",
  DRIVER_PHOTO_UPDATED: "CONFIG",
  DRIVER_PHOTO_REMOVED: "CONFIG",
  DRIVER_ASSIGNED: "CONFIG",
  DRIVER_UNASSIGNED: "CONFIG",
  DISCOUNT_REQUEST_APPROVED: "CONFIG",
  DISCOUNT_REQUEST_REJECTED: "CONFIG",
  DISCOUNT_CREDENTIAL_UPDATED: "CONFIG",
  DISCOUNT_REQUEST_WITHDRAWN: "CONFIG",
  NOTIFICATION_PREFERENCES_UPDATED: "CONFIG",
  PROD_BOOTSTRAP_SUPERADMIN_CREATED: "CONFIG",
  PROD_BOOTSTRAP_TEST_ACCOUNTS_DEACTIVATED: "CONFIG",
  DRIVER_ASSIGNED_TO_VESSEL: "CONFIG",
  DRIVER_UNASSIGNED_FROM_VESSEL: "CONFIG",
  DISCOUNT_APPROVED: "CONFIG",
  DISCOUNT_REJECTED: "CONFIG",
  TRIP_FINISHED_RETURN_QUEUED: "OPERATION",
  INCIDENT_REPORTED: "OPERATION",
  SERVICE_SUSPENDED: "OPERATION",
  SERVICE_RESUMED: "OPERATION",
  EXTRA_SERVICE_ENABLED: "OPERATION",
  EXTRA_SERVICE_DISABLED: "OPERATION",
  SERVICE_CHANGE_REQUESTED: "OPERATION",
  SERVICE_CHANGE_REQUEST_CANCELLED: "OPERATION",
  SERVICE_CHANGE_ACCEPTED: "OPERATION",
  SERVICE_CHANGE_REJECTED: "OPERATION",
};

/** Clasifica cualquier acción de auditoría en su categoría (con respaldo por prefijo). */
export function auditActionCategory(action: string): AuditCategory {
  const known = ACTION_CATEGORY_MAP[action];
  if (known) return known;
  if (
    /^(LOGIN_|LOGOUT|SESSION_|PASSWORD_|DEVICE_|ACCOUNT_LOCKED|EMAIL_|USER_REGISTERED)/.test(action)
  ) {
    return "ACCESS";
  }
  if (/^(WALLET_|CASH_|TOPUP_|WEBHOOK_|TICKET_OFFICE_)/.test(action)) {
    return "MONEY";
  }
  if (/^(BOARDING_|DEPARTURE_|TRIP_|WAITLIST_|ANNOUNCEMENT_|SERVICE_)/.test(action)) {
    return "OPERATION";
  }
  return "CONFIG";
}

/** Lista de acciones conocidas pertenecientes a una categoría (útil para consultas SQL). */
export function auditActionsForCategory(category: AuditCategory): string[] {
  return Object.entries(ACTION_CATEGORY_MAP)
    .filter(([, cat]) => cat === category)
    .map(([action]) => action);
}

export function auditActionLabel(action: string): string {
  return AUDIT_ACTION_LABELS[action] ?? action;
}

function formatCents(cents: number): string {
  const pesos = cents / 100;
  return `$${pesos.toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const REASON_LABELS: Record<string, string> = {
  WRONG_PASSWORD: "Contraseña incorrecta",
  UNKNOWN_EMAIL: "Correo no registrado",
  PENDING: "Pendiente de aprobación",
  REVOKED: "Computadora revocada",
  WRONG_DOCK: "Computadora de otro muelle",
  WRONG_AREA: "Computadora de otra área",
  BOAT: "Lanchas",
  FERRY: "Transbordador",
  GENERAL: "General",
  ACTIVE: "Activa",
  INACTIVE: "Desactivada",
  BLOCKED: "Bloqueada",
  ADMIN: "Administrador",
  DRIVER: "Chofer",
  INVITATION_LINK: "Enlace de invitación enviado",
  TEMPORARY_PASSWORD_FALLBACK: "Respaldo con contraseña temporal",
  MALFORMED: "Formato de QR no válido",
  TAMPERED: "QR inválido o alterado",
  EXPIRED: "QR vencido",
  ALREADY_USED: "QR ya usado",
};

function translateToken(value: unknown): string {
  if (typeof value !== "string") return String(value ?? "");
  return REASON_LABELS[value] ?? value;
}

/**
 * Resume en español legible el contenido ya saneado de `details` para la columna «Detalle».
 * Nunca incluye claves sensibles (asume entrada pasada por `redactAuditDetails`).
 */
export function summarizeAuditDetails(action: string, details: unknown): string {
  if (action === "LOGIN_SUCCEEDED" && (!details || typeof details !== "object")) {
    return "Acceso correcto";
  }
  if (!details || typeof details !== "object" || Array.isArray(details)) {
    return "—";
  }

  const d = details as Record<string, unknown>;
  const parts: string[] = [];

  if (typeof d.amountCents === "number") {
    parts.push(formatCents(d.amountCents));
  } else if (typeof d.totalAmountCents === "number") {
    parts.push(formatCents(d.totalAmountCents));
  } else if (typeof d.totalCents === "number") {
    parts.push(formatCents(d.totalCents));
  } else if (typeof d.amount === "string" || typeof d.amount === "number") {
    parts.push(`$${d.amount}`);
  }

  if (typeof d.ticketCount === "number") {
    parts.push(`${d.ticketCount} ${d.ticketCount === 1 ? "boleto" : "boletos"}`);
  }
  if (typeof d.seatNumber === "number") {
    parts.push(`Lugar ${d.seatNumber}`);
  }
  if (typeof d.attempts === "number") {
    parts.push(`${d.attempts} intentos fallidos`);
  }
  if (typeof d.failedLoginAttempts === "number" && d.failedLoginAttempts > 0) {
    parts.push(`${d.failedLoginAttempts} intentos fallidos`);
  }
  if (typeof d.role === "string") {
    parts.push(translateToken(d.role));
  }
  if (typeof d.name === "string" && d.name.trim()) {
    parts.push(`«${d.name.trim()}»`);
  }
  if (typeof d.from === "string" && typeof d.to === "string") {
    parts.push(`${translateToken(d.from)} → ${translateToken(d.to)}`);
  } else if (typeof d.from === "string") {
    parts.push(`Desde ${translateToken(d.from)}`);
  }
  if (typeof d.sessionsClosed === "number") {
    parts.push(
      `${d.sessionsClosed} ${d.sessionsClosed === 1 ? "sesión cerrada" : "sesiones cerradas"}`,
    );
  }
  if (typeof d.credentialsRevoked === "number") {
    parts.push(
      `${d.credentialsRevoked} ${d.credentialsRevoked === 1 ? "QR revocado" : "QR revocados"}`,
    );
  }
  if (typeof d.reason === "string" && d.reason.trim()) {
    const trimmed = d.reason.trim();
    parts.push(
      action === "BOARDING_QR_REJECTED" && trimmed === "REVOKED"
        ? "QR de sesión cerrada"
        : translateToken(trimmed),
    );
  }
  if (typeof d.delivery === "string") {
    parts.push(translateToken(d.delivery));
  }
  if (typeof d.requestedBy === "string") {
    // El id del chofer queda en el detalle completo; en el resumen basta con el origen.
    parts.push("A solicitud del chofer");
  }
  if (typeof d.subject === "string") {
    parts.push(d.subject);
  }

  if (parts.length > 0) return parts.join(" · ");

  // Respaldo genérico seguro con las primeras 3 propiedades escalares no sensibles.
  const fallback = Object.entries(d)
    .filter(([, value]) => value !== null && value !== undefined && typeof value !== "object")
    .slice(0, 3)
    .map(([key, value]) => `${key}: ${String(value)}`);

  return fallback.length > 0 ? fallback.join(" · ") : "—";
}

/** Nombre legible del equipo en la bitácora (computadora autorizada, celular del chofer o equipo nuevo). */
export function auditDeviceDisplay(row: {
  deviceName: string | null;
  action: string;
  userRole?: string | null;
}): string {
  if (row.deviceName) return row.deviceName;
  if (row.action === "DEVICE_APPROVAL_REQUESTED" || row.action === "LOGIN_REJECTED_DEVICE") {
    return "Equipo nuevo";
  }
  if (row.userRole === "DRIVER") return "Celular del chofer";
  return "—";
}
