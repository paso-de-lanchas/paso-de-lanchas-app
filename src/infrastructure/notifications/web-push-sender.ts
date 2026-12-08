import * as webpush from "web-push";

import type { PushSender, PushSendOptions } from "@/application/notifications/ports";
import type { PushPayload } from "@/domain/notifications/notification";
import type { PrismaClient } from "@/generated/prisma/client";
import { prisma } from "@/infrastructure/db/prisma";
import { env } from "@/lib/env";

const DEFAULT_TTL_SECONDS = 12 * 60 * 60; // 12 horas
const BATCH_CONCURRENCY = 20;

let vapidInitialized = false;
let vapidMissingLogged = false;

interface StoredSubscription {
  id: string;
  endpoint: string;
  keys: unknown;
}

function isWebPushKeys(value: unknown): value is { p256dh: string; auth: string } {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.p256dh === "string" &&
    record.p256dh.length > 0 &&
    typeof record.auth === "string" &&
    record.auth.length > 0
  );
}

function getHttpStatusCode(error: unknown): number | null {
  if (!error || typeof error !== "object") return null;
  const code = (error as { statusCode?: unknown }).statusCode;
  return typeof code === "number" ? code : null;
}

function isValidVapidSubject(subject: string | undefined): subject is string {
  return Boolean(subject && (subject.startsWith("mailto:") || subject.startsWith("https://")));
}

/** Push activo solo con las 3 variables y un `VAPID_SUBJECT` que empiece con mailto: o https://. */
export function isWebPushConfigured(): boolean {
  return Boolean(
    env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && isValidVapidSubject(env.VAPID_SUBJECT),
  );
}

function ensureVapidConfigured(): boolean {
  if (!isWebPushConfigured()) {
    if (!vapidMissingLogged) {
      vapidMissingLogged = true;
      console.info(
        "[web-push] Llaves VAPID no configuradas (o VAPID_SUBJECT no empieza con mailto: o https://); se omite el envío push.",
      );
    }
    return false;
  }

  if (!vapidInitialized) {
    webpush.setVapidDetails(env.VAPID_SUBJECT!, env.VAPID_PUBLIC_KEY!, env.VAPID_PRIVATE_KEY!);
    vapidInitialized = true;
  }
  return true;
}

export class WebPushSender implements PushSender {
  constructor(private readonly db: PrismaClient = prisma) {}

  async sendToUsers(
    userIds: string[],
    payload: PushPayload,
    options?: PushSendOptions,
  ): Promise<void> {
    if (userIds.length === 0 || !ensureVapidConfigured()) return;

    const subscriptions = await this.db.pushSubscription.findMany({
      where: {
        userId: { in: userIds },
        user: {
          role: "PASSENGER",
          status: "ACTIVE",
          deletedAt: null,
          notificationsEnabled: true,
        },
      },
      select: { id: true, endpoint: true, keys: true },
    });

    await this.deliverInBatches(subscriptions, payload, options);
  }

  async sendToEnabledPassengers(payload: PushPayload, options?: PushSendOptions): Promise<void> {
    if (!ensureVapidConfigured()) return;

    const subscriptions = await this.db.pushSubscription.findMany({
      where: {
        user: {
          role: "PASSENGER",
          status: "ACTIVE",
          deletedAt: null,
          notificationsEnabled: true,
        },
      },
      select: { id: true, endpoint: true, keys: true },
    });

    await this.deliverInBatches(subscriptions, payload, options);
  }

  private async deliverInBatches(
    subscriptions: StoredSubscription[],
    payload: PushPayload,
    options?: PushSendOptions,
  ): Promise<void> {
    if (subscriptions.length === 0) return;

    const serializedPayload = JSON.stringify(payload);
    const requestOptions: webpush.RequestOptions = {
      TTL: options?.ttlSeconds ?? DEFAULT_TTL_SECONDS,
      urgency: options?.urgency ?? "normal",
    };

    const expiredIds: string[] = [];

    for (let i = 0; i < subscriptions.length; i += BATCH_CONCURRENCY) {
      const batch = subscriptions.slice(i, i + BATCH_CONCURRENCY);
      await Promise.all(
        batch.map(async (sub) => {
          if (!isWebPushKeys(sub.keys)) {
            expiredIds.push(sub.id);
            return;
          }
          try {
            await webpush.sendNotification(
              { endpoint: sub.endpoint, keys: sub.keys },
              serializedPayload,
              requestOptions,
            );
          } catch (error) {
            const statusCode = getHttpStatusCode(error);
            if (statusCode === 404 || statusCode === 410) {
              expiredIds.push(sub.id);
              return;
            }
            console.error(
              "[web-push] Falló envío push",
              statusCode ? `(HTTP ${statusCode})` : "(error de red/servicio)",
            );
          }
        }),
      );
    }

    if (expiredIds.length > 0) {
      try {
        await this.db.pushSubscription.deleteMany({
          where: { id: { in: expiredIds } },
        });
      } catch {
        console.error("[web-push] No se pudieron limpiar suscripciones vencidas.");
      }
    }
  }
}
