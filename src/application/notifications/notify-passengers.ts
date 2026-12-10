import type { Clock } from "@/application/shared/ports";
import { systemClock } from "@/application/shared/ports";
import {
  NOTIFICATION_TYPES,
  type NotificationDraft,
  toPushPayload,
} from "@/domain/notifications/notification";

import type { NotificationRepository, PushSender, PushSendOptions } from "./ports";

export interface NotifyPassengersOptions {
  url?: string;
  sendPush?: boolean;
  urgency?: PushSendOptions["urgency"];
}

export interface NotifyPassengersDeps {
  repo: NotificationRepository;
  push?: PushSender;
  clock?: Clock;
  /** Permite diferir el envío push fuera de la respuesta (p. ej. `after` de `next/server`). */
  schedulePush?: (task: () => Promise<void>) => void;
}

/**
 * Difunde una notificación a todos los pasajeros activos con notificaciones habilitadas:
 * 1) Crea los registros en la bandeja (`notifications`).
 * 2) Envía Web Push (si `sendPush !== false`), sin lanzar si falla el envío push.
 */
export function createNotifyPassengers(deps: NotifyPassengersDeps) {
  const clock = deps.clock ?? systemClock;

  return async function notifyPassengers(
    draft: NotificationDraft,
    options: NotifyPassengersOptions = {},
  ): Promise<number> {
    const createdCount = await deps.repo.createForEnabledPassengers({
      ...draft,
      createdAt: clock.now(),
    });

    const shouldSendPush = options.sendPush !== false && Boolean(deps.push);
    if (!shouldSendPush || !deps.push) {
      return createdCount;
    }

    const pushSender = deps.push;
    const payload = toPushPayload(draft, {
      url: options.url ?? "/pasajero/notificaciones",
    });
    const urgency: PushSendOptions["urgency"] =
      options.urgency ?? (draft.type === NOTIFICATION_TYPES.SERVICE_SUSPENDED ? "high" : "normal");

    const runPush = async () => {
      try {
        await pushSender.sendToEnabledPassengers(payload, { urgency });
      } catch (error) {
        console.error(
          "[notifications] Error inesperado al enviar Web Push:",
          error instanceof Error ? error.name : "UnknownError",
        );
      }
    };

    if (deps.schedulePush) {
      deps.schedulePush(runPush);
    } else {
      await runPush();
    }

    return createdCount;
  };
}
