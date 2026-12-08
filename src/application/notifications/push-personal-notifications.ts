import {
  NOTIFICATION_TYPES,
  type PersonalNotification,
  type PushPayload,
  toPushPayload,
} from "@/domain/notifications/notification";

import type { PushSender, PushSendOptions } from "./ports";

export interface PushPersonalNotificationsDeps {
  push: PushSender;
  /** Permite diferir el envío push fuera de la respuesta (p. ej. `(task) => after(task)`). */
  schedule?: (task: () => Promise<void>) => void;
}

/** Resuelve la ruta interna que abrirá la notificación push según su tipo. */
export function resolvePersonalNotificationUrl(type: string): string {
  switch (type) {
    case NOTIFICATION_TYPES.RECHARGE_CREDITED:
    case NOTIFICATION_TYPES.TRIP_CANCELLED_REFUND:
    case NOTIFICATION_TYPES.BOARDING_CANCELLED_REFUND:
    case NOTIFICATION_TYPES.INCIDENT_REFUNDED:
    case "DEPARTURE_CANCELLED":
    case "REFUND":
      return "/pasajero/saldo";
    case NOTIFICATION_TYPES.INCIDENT_REASSIGNED:
    default:
      return "/pasajero/notificaciones";
  }
}

/**
 * Envía Web Push para notificaciones personales ya persistidas en transacción.
 * - Agrupa usuarios que comparten el mismo payload para evitar consultas repetidas.
 * - Si se provee `schedule` (p. ej. `after()` de `next/server`), difiere el envío fuera de la respuesta.
 * - Nunca lanza: registra cualquier fallo sin incluir datos personales.
 */
export function createPushPersonalNotifications(deps: PushPersonalNotificationsDeps) {
  return async function pushPersonalNotifications(
    notifications: readonly PersonalNotification[],
    options?: PushSendOptions,
  ): Promise<void> {
    if (notifications.length === 0) return;

    const groups = new Map<string, { payload: PushPayload; userIds: Set<string> }>();
    for (const item of notifications) {
      if (!item.userId) continue;
      const url = resolvePersonalNotificationUrl(item.draft.type);
      const payload = toPushPayload(item.draft, { url });
      const key = JSON.stringify(payload);
      const existing = groups.get(key);
      if (existing) {
        existing.userIds.add(item.userId);
      } else {
        groups.set(key, { payload, userIds: new Set([item.userId]) });
      }
    }

    if (groups.size === 0) return;

    const batches = Array.from(groups.values()).map((group) => ({
      userIds: Array.from(group.userIds),
      payload: group.payload,
    }));

    const runPush = async () => {
      for (const batch of batches) {
        try {
          await deps.push.sendToUsers(batch.userIds, batch.payload, options);
        } catch (error) {
          console.error(
            "[notifications] Error inesperado al enviar Web Push personal:",
            error instanceof Error ? error.name : "UnknownError",
          );
        }
      }
    };

    if (deps.schedule) {
      try {
        deps.schedule(runPush);
      } catch (error) {
        console.error(
          "[notifications] Error inesperado al programar Web Push personal:",
          error instanceof Error ? error.name : "UnknownError",
        );
      }
      return;
    }

    await runPush();
  };
}
