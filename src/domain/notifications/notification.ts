import { z } from "zod";

import { SERVICE_TIMEZONE } from "@/domain/schedule/service-hours";

export const NOTIFICATION_TYPES = {
  RECHARGE_CREDITED: "RECHARGE_CREDITED",
  SERVICE_ANNOUNCEMENT: "SERVICE_ANNOUNCEMENT",
  SERVICE_SUSPENDED: "SERVICE_SUSPENDED",
  SERVICE_RESUMED: "SERVICE_RESUMED",
  EXTRA_SERVICE: "EXTRA_SERVICE",
  FARE_CHANGED: "FARE_CHANGED",
  SCHEDULE_CHANGED: "SCHEDULE_CHANGED",
  TRIP_CANCELLED_REFUND: "TRIP_CANCELLED_REFUND",
  BOARDING_CANCELLED_REFUND: "BOARDING_CANCELLED_REFUND",
  PASSENGER_TICKETS_CANCELLED: "PASSENGER_TICKETS_CANCELLED",
  INCIDENT_REASSIGNED: "INCIDENT_REASSIGNED",
  INCIDENT_REFUNDED: "INCIDENT_REFUNDED",
} as const;

export type KnownNotificationType = (typeof NOTIFICATION_TYPES)[keyof typeof NOTIFICATION_TYPES];

export interface NotificationItem {
  id: string;
  userId: string;
  type: string;
  title: string;
  body: string;
  readAt: Date | null;
  createdAt: Date;
}

export interface NotificationDraft {
  type: string;
  title: string;
  body: string;
}

export interface PersonalNotification {
  userId: string;
  draft: NotificationDraft;
}

export interface PartitionedNotifications {
  unreadCount: number;
  unread: NotificationItem[];
  read: NotificationItem[];
}

export const createNotificationInputSchema = z.object({
  userId: z.string().uuid("El identificador del pasajero no es válido."),
  type: z
    .string()
    .trim()
    .min(1, "El tipo de notificación es obligatorio.")
    .max(40, "El tipo de notificación no puede superar 40 caracteres."),
  title: z
    .string()
    .trim()
    .min(1, "El título de la notificación es obligatorio.")
    .max(120, "El título no puede superar 120 caracteres."),
  body: z
    .string()
    .trim()
    .min(1, "El contenido de la notificación es obligatorio.")
    .max(1000, "El contenido no puede superar 1000 caracteres."),
});

export const serviceAnnouncementNotificationSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "El título del aviso es obligatorio.")
    .max(100, "El título del aviso no puede superar 100 caracteres."),
  message: z
    .string()
    .trim()
    .min(1, "El mensaje del aviso es obligatorio.")
    .max(800, "El mensaje del aviso no puede superar 800 caracteres."),
  suspended: z.boolean().optional().default(false),
  dockName: z.string().trim().min(1).max(60).nullable().optional(),
});

export const markNotificationReadSchema = z.object({
  notificationId: z.string().uuid("El identificador de la notificación no es válido."),
});

export const updateNotificationPreferencesSchema = z.object({
  enabled: z.boolean({
    error: "Debes indicar si deseas activar o desactivar las notificaciones.",
  }),
});

function formatPesosFromCents(cents: number): string {
  return `$${(cents / 100).toFixed(2)} MXN`;
}

/** Etiqueta legible para mostrar en la tarjeta del pasajero (incluye tipos creados por #46). */
export function getNotificationCategoryLabel(type: string): string {
  switch (type) {
    case NOTIFICATION_TYPES.RECHARGE_CREDITED:
      return "Saldo y recargas";
    case NOTIFICATION_TYPES.SERVICE_ANNOUNCEMENT:
      return "Aviso del servicio";
    case NOTIFICATION_TYPES.SERVICE_SUSPENDED:
      return "Suspensión de servicio";
    case NOTIFICATION_TYPES.SERVICE_RESUMED:
      return "Servicio reanudado";
    case NOTIFICATION_TYPES.EXTRA_SERVICE:
      return "Servicio extraordinario";
    case NOTIFICATION_TYPES.FARE_CHANGED:
      return "Tarifas";
    case NOTIFICATION_TYPES.SCHEDULE_CHANGED:
      return "Horario";
    case NOTIFICATION_TYPES.TRIP_CANCELLED_REFUND:
    case NOTIFICATION_TYPES.BOARDING_CANCELLED_REFUND:
    case NOTIFICATION_TYPES.PASSENGER_TICKETS_CANCELLED:
    case NOTIFICATION_TYPES.INCIDENT_REFUNDED:
    case "DEPARTURE_CANCELLED":
    case "REFUND":
      return "Viaje y reembolso";
    case NOTIFICATION_TYPES.INCIDENT_REASSIGNED:
      return "Incidente";
    default:
      return "Aviso";
  }
}

/** Construye la notificación de recarga acreditada (RF-106). */
export function buildRechargeCreditedNotification(params: {
  amountCents: number;
  method: "CASH" | "ONLINE";
  balanceAfterCents: number;
}): NotificationDraft {
  const channelLabel = params.method === "CASH" ? "en taquilla" : "en línea";
  return {
    type: NOTIFICATION_TYPES.RECHARGE_CREDITED,
    title: "Recarga acreditada",
    body: `Se acreditaron ${formatPesosFromCents(params.amountCents)} (${channelLabel}) a tu monedero. Nuevo saldo: ${formatPesosFromCents(params.balanceAfterCents)}.`,
  };
}

/** Construye la notificación de aviso operativo o suspensión de servicio (RF-107). */
export function buildServiceAnnouncementNotification(params: {
  title: string;
  message: string;
  suspended?: boolean;
  dockName?: string | null;
}): NotificationDraft {
  const dockPrefix = params.dockName ? `[${params.dockName}] ` : "";
  if (params.suspended) {
    return {
      type: NOTIFICATION_TYPES.SERVICE_SUSPENDED,
      title: `${dockPrefix}Servicio suspendido: ${params.title}`.slice(0, 120),
      body: params.message,
    };
  }
  return {
    type: NOTIFICATION_TYPES.SERVICE_ANNOUNCEMENT,
    title: `${dockPrefix}${params.title}`.slice(0, 120),
    body: params.message,
  };
}

/** Construye la notificación de salida cancelada con reembolso (RF-108). */
export function buildTripCancelledRefundNotification(params: {
  originDockName: string;
  destinationDockName: string;
  refundAmountCents: number;
  reason?: string | null;
}): NotificationDraft {
  const reasonText = params.reason ? ` Motivo: ${params.reason}.` : "";
  return {
    type: NOTIFICATION_TYPES.TRIP_CANCELLED_REFUND,
    title: "Salida cancelada con reembolso",
    body: `Tu cruce ${params.originDockName} → ${params.destinationDockName} fue cancelado. Se reembolsaron ${formatPesosFromCents(params.refundAmountCents)} a tu monedero.${reasonText}`,
  };
}

/** Construye la notificación de boleto cancelado en taquilla con reembolso al monedero. */
export function buildBoardingCancelledRefundNotification(params: {
  refundAmountCents: number;
  reason?: string | null;
}): NotificationDraft {
  const trimmedReason = params.reason?.trim();
  const normalizedReason = trimmedReason
    ? trimmedReason.endsWith(".")
      ? trimmedReason
      : `${trimmedReason}.`
    : "";
  const reasonText = normalizedReason ? ` Motivo: ${normalizedReason}` : "";
  return {
    type: NOTIFICATION_TYPES.BOARDING_CANCELLED_REFUND,
    title: "Boleto cancelado con reembolso",
    body: `Se reembolsaron ${formatPesosFromCents(params.refundAmountCents)} a tu monedero.${reasonText}`,
  };
}

/** Construye la notificación de boleto cancelado en taquilla sin reembolso (abordaje cerrado o transbordador). */
export function buildBoardingCancelledNoRefundNotification(params: {
  reason?: string | null;
  vesselKind?: "BOAT" | "FERRY";
}): NotificationDraft {
  const trimmedReason = params.reason?.trim();
  const normalizedReason = trimmedReason
    ? trimmedReason.endsWith(".")
      ? trimmedReason
      : `${trimmedReason}.`
    : "";
  const reasonText = normalizedReason ? ` Motivo: ${normalizedReason}` : "";
  const noRefundReason =
    params.vesselKind === "FERRY"
      ? "En el transbordador no hay reembolso."
      : "No hubo reembolso porque el abordaje ya estaba cerrado.";
  return {
    type: NOTIFICATION_TYPES.BOARDING_CANCELLED_REFUND,
    title: "Boleto cancelado",
    body: `Tu boleto fue cancelado en taquilla. ${noRefundReason}${reasonText}`,
  };
}

/** Construye la notificación cuando el pasajero cancela uno o varios boletos desde la app. */
export function buildPassengerTicketsCancelledNotification(params: {
  count: number;
  refundCents: number | null;
  vesselKind?: "BOAT" | "FERRY";
}): NotificationDraft {
  const plural = params.count === 1 ? "boleto" : "boletos";
  if (params.refundCents !== null && params.refundCents > 0) {
    return {
      type: NOTIFICATION_TYPES.PASSENGER_TICKETS_CANCELLED,
      title:
        params.count === 1 ? "Boleto cancelado con reembolso" : "Boletos cancelados con reembolso",
      body: `Cancelaste ${params.count} ${plural}. Se reembolsaron ${formatPesosFromCents(params.refundCents)} a tu monedero.`,
    };
  }
  const noRefundReason =
    params.vesselKind === "FERRY"
      ? "En el transbordador no hay reembolso."
      : "No hubo reembolso porque el abordaje ya estaba cerrado.";
  return {
    type: NOTIFICATION_TYPES.PASSENGER_TICKETS_CANCELLED,
    title: params.count === 1 ? "Boleto cancelado" : "Boletos cancelados",
    body: `Cancelaste ${params.count} ${plural}. ${noRefundReason}`,
  };
}

const mexicoTimeFormatter = new Intl.DateTimeFormat("es-MX", {
  timeZone: SERVICE_TIMEZONE,
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const mexicoDateTimeFormatter = new Intl.DateTimeFormat("es-MX", {
  timeZone: SERVICE_TIMEZONE,
  dateStyle: "medium",
  timeStyle: "short",
});

const FARE_CATEGORY_LABELS: Record<
  "GENERAL" | "STUDENT" | "INAPAM" | "PEDESTRIAN" | "VEHICLE",
  string
> = {
  GENERAL: "General",
  STUDENT: "Estudiante",
  INAPAM: "INAPAM",
  PEDESTRIAN: "Peatón",
  VEHICLE: "Vehículo",
};

const WEEKDAY_SHORT_LABELS: Record<number, string> = {
  0: "Dom",
  1: "Lun",
  2: "Mar",
  3: "Mié",
  4: "Jue",
  5: "Vie",
  6: "Sáb",
};

/** Construye la notificación de reanudación del servicio en ambos muelles. */
export function buildServiceResumedNotification(params?: {
  reason?: string | null;
  dockName?: string | null;
}): NotificationDraft {
  const dockPrefix = params?.dockName ? `[${params.dockName}] ` : "";
  const reason = params?.reason?.trim();
  const body = reason
    ? `El servicio de cruces se ha reanudado. ${reason}`
    : "El servicio de cruces se ha reanudado en ambos muelles.";
  return {
    type: NOTIFICATION_TYPES.SERVICE_RESUMED,
    title: `${dockPrefix}Servicio reanudado`.slice(0, 120),
    body,
  };
}

/** Construye la notificación de servicio extraordinario (activado o desactivado). */
export function buildExtraServiceNotification(params: {
  enabled: boolean;
  reason?: string | null;
  endsAt?: Date | null;
  dockName?: string | null;
}): NotificationDraft {
  const dockPrefix = params.dockName ? `[${params.dockName}] ` : "";
  const reason = params.reason?.trim();

  if (!params.enabled) {
    const body = reason
      ? `El servicio extraordinario ha finalizado. ${reason}`
      : "El servicio extraordinario ha finalizado. Vuelve el horario habitual.";
    return {
      type: NOTIFICATION_TYPES.EXTRA_SERVICE,
      title: `${dockPrefix}Fin de servicio extraordinario`.slice(0, 120),
      body,
    };
  }

  const untilText = params.endsAt
    ? ` hasta las ${mexicoTimeFormatter.format(params.endsAt)} h`
    : "";
  const reasonSuffix = reason ? ` Motivo: ${reason}.` : "";
  return {
    type: NOTIFICATION_TYPES.EXTRA_SERVICE,
    title: `${dockPrefix}Servicio extraordinario activo`.slice(0, 120),
    body: `Hay cruces en horario extraordinario en ambos muelles${untilText}.${reasonSuffix}`,
  };
}

/** Construye la notificación de actualización o programación de tarifa. */
export function buildFareChangedNotification(params: {
  vesselKind: "BOAT" | "FERRY";
  category: "GENERAL" | "STUDENT" | "INAPAM" | "PEDESTRIAN" | "VEHICLE";
  vehicleTypeName?: string | null;
  previousAmountCents?: number | null;
  newAmountCents: number;
  validFrom?: Date | null;
  now?: Date;
}): NotificationDraft {
  const vesselLabel = params.vesselKind === "FERRY" ? "Transbordador" : "Lancha";
  const conceptLabel =
    params.category === "VEHICLE" && params.vehicleTypeName?.trim()
      ? params.vehicleTypeName.trim()
      : FARE_CATEGORY_LABELS[params.category];

  const newFormatted = formatPesosFromCents(params.newAmountCents);
  const priceChange =
    typeof params.previousAmountCents === "number"
      ? `${formatPesosFromCents(params.previousAmountCents)} → ${newFormatted}`
      : newFormatted;

  const referenceNow = params.now ?? new Date();
  const isFuture =
    params.validFrom instanceof Date &&
    Number.isFinite(params.validFrom.getTime()) &&
    params.validFrom.getTime() > referenceNow.getTime() + 60_000;

  const effectiveText = isFuture
    ? ` Entra en vigor el ${mexicoDateTimeFormatter.format(params.validFrom!)} (hora de México).`
    : " Ya está vigente.";

  return {
    type: NOTIFICATION_TYPES.FARE_CHANGED,
    title: `Cambio de tarifa: ${vesselLabel} (${conceptLabel})`.slice(0, 120),
    body: `La tarifa de ${vesselLabel.toLowerCase()} · ${conceptLabel} cambió: ${priceChange}.${effectiveText}`,
  };
}

function trimHHMM(raw: string): string {
  const match = /^(\d{1,2}):(\d{2})/.exec(raw.trim());
  if (!match) return raw.trim();
  return `${match[1]!.padStart(2, "0")}:${match[2]!}`;
}

/** Resume un horario semanal en texto compacto legible para el pasajero. */
function summarizeWeeklyHours(
  hours: readonly { weekday: number; opensAt: string; closesAt: string }[],
): string {
  if (hours.length === 0) return "Consulta el nuevo horario en la app.";
  const ordered = [...hours].sort((a, b) => a.weekday - b.weekday);
  const ranges = ordered.map((h) => ({
    weekday: h.weekday,
    slot: `${trimHHMM(h.opensAt)}–${trimHHMM(h.closesAt)}`,
  }));

  const uniqueSlots = new Set(ranges.map((r) => r.slot));
  if (ranges.length === 7 && uniqueSlots.size === 1) {
    return `Todos los días de ${ranges[0]!.slot} h.`;
  }

  // Agrupa días consecutivos en orden lunes..domingo cuando comparten el mismo horario.
  const monFirstOrder = [1, 2, 3, 4, 5, 6, 0];
  const byDay = new Map(ranges.map((r) => [r.weekday, r.slot]));
  const groups: { days: number[]; slot: string }[] = [];
  for (const day of monFirstOrder) {
    const slot = byDay.get(day);
    if (!slot) continue;
    const last = groups[groups.length - 1];
    if (last && last.slot === slot) {
      last.days.push(day);
    } else {
      groups.push({ days: [day], slot });
    }
  }

  return (
    groups
      .map((g) => {
        const first = WEEKDAY_SHORT_LABELS[g.days[0]!] ?? String(g.days[0]);
        const last = WEEKDAY_SHORT_LABELS[g.days[g.days.length - 1]!] ?? "";
        const dayText = g.days.length === 1 ? first : `${first}–${last}`;
        return `${dayText} ${g.slot}`;
      })
      .join(", ") + "."
  );
}

/** Construye la notificación de cambio en el horario semanal de un muelle. */
export function buildScheduleChangedNotification(params: {
  dockName: string;
  hours: readonly { weekday: number; opensAt: string; closesAt: string }[];
}): NotificationDraft {
  const dock = params.dockName.trim() || "el muelle";
  const summary = summarizeWeeklyHours(params.hours);
  return {
    type: NOTIFICATION_TYPES.SCHEDULE_CHANGED,
    title: `Cambio de horario · Muelle ${dock}`.slice(0, 120),
    body: `Se actualizó el horario semanal del muelle ${dock}: ${summary}`,
  };
}

export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
}

const MAX_PUSH_PAYLOAD_BYTES = 3072; // 3 KB
const utf8Encoder = new TextEncoder();

function byteLengthUtf8(text: string): number {
  return utf8Encoder.encode(text).length;
}

/** Convierte un borrador de notificación en payload Web Push (JSON <= 3 KB, URL interna). */
export function toPushPayload(
  draft: NotificationDraft,
  options: { url: string; tag?: string },
): PushPayload {
  const safeUrl =
    options.url.startsWith("/") && !options.url.startsWith("//")
      ? options.url
      : "/pasajero/notificaciones";
  const title = draft.title.trim().slice(0, 120);
  const tag = (options.tag ?? draft.type).trim().slice(0, 64) || "aviso";
  let body = draft.body.trim();

  const build = (b: string): PushPayload => ({ title, body: b, url: safeUrl, tag });
  if (byteLengthUtf8(JSON.stringify(build(body))) <= MAX_PUSH_PAYLOAD_BYTES) {
    return build(body);
  }

  // Recorta el cuerpo con búsqueda binaria para garantizar JSON <= 3 KB incluso con tildes/emojis.
  let low = 0;
  let high = body.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const candidate = `${body.slice(0, mid).trimEnd()}…`;
    if (byteLengthUtf8(JSON.stringify(build(candidate))) <= MAX_PUSH_PAYLOAD_BYTES) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }

  body = low > 0 ? `${body.slice(0, low).trimEnd()}…` : "";
  return build(body);
}

/** Separa notificaciones en no leídas y leídas ordenadas de la más reciente a la más antigua. */
export function partitionNotifications(
  items: readonly NotificationItem[],
): PartitionedNotifications {
  const sorted = [...items].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const unread = sorted.filter((item) => item.readAt === null);
  const read = sorted.filter((item) => item.readAt !== null);
  return {
    unreadCount: unread.length,
    unread,
    read,
  };
}

export interface SerializedNotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  readAt: string | null;
  createdAt: string;
}

export interface SerializedPartitionedNotifications {
  unreadCount: number;
  unread: SerializedNotificationItem[];
  read: SerializedNotificationItem[];
}

export function serializeNotifications(
  data: PartitionedNotifications,
): SerializedPartitionedNotifications {
  const serializeItem = (item: NotificationItem): SerializedNotificationItem => ({
    id: item.id,
    type: item.type,
    title: item.title,
    body: item.body,
    readAt: item.readAt ? item.readAt.toISOString() : null,
    createdAt: item.createdAt.toISOString(),
  });

  return {
    unreadCount: data.unreadCount,
    unread: data.unread.map(serializeItem),
    read: data.read.map(serializeItem),
  };
}
