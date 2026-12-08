import { describe, expect, it, vi } from "vitest";

import {
  buildBoardingCancelledRefundNotification,
  buildRechargeCreditedNotification,
  NOTIFICATION_TYPES,
  type PersonalNotification,
} from "@/domain/notifications/notification";

import type { PushSender } from "./ports";
import {
  createPushPersonalNotifications,
  resolvePersonalNotificationUrl,
} from "./push-personal-notifications";

function makePushStub(): PushSender {
  return {
    sendToUsers: vi.fn().mockResolvedValue(undefined),
    sendToEnabledPassengers: vi.fn().mockResolvedValue(undefined),
  };
}

describe("createPushPersonalNotifications", () => {
  it("resuelve la URL interna por tipo de notificación", () => {
    expect(resolvePersonalNotificationUrl(NOTIFICATION_TYPES.RECHARGE_CREDITED)).toBe(
      "/pasajero/saldo",
    );
    expect(resolvePersonalNotificationUrl(NOTIFICATION_TYPES.TRIP_CANCELLED_REFUND)).toBe(
      "/pasajero/saldo",
    );
    expect(resolvePersonalNotificationUrl(NOTIFICATION_TYPES.BOARDING_CANCELLED_REFUND)).toBe(
      "/pasajero/saldo",
    );
    expect(resolvePersonalNotificationUrl(NOTIFICATION_TYPES.INCIDENT_REFUNDED)).toBe(
      "/pasajero/saldo",
    );
    expect(resolvePersonalNotificationUrl("DEPARTURE_CANCELLED")).toBe("/pasajero/saldo");
    expect(resolvePersonalNotificationUrl("REFUND")).toBe("/pasajero/saldo");
    expect(resolvePersonalNotificationUrl(NOTIFICATION_TYPES.INCIDENT_REASSIGNED)).toBe(
      "/pasajero/notificaciones",
    );
    expect(resolvePersonalNotificationUrl(NOTIFICATION_TYPES.SERVICE_ANNOUNCEMENT)).toBe(
      "/pasajero/notificaciones",
    );
  });

  it("agrupa usuarios con el mismo payload, deduplica userIds y programa con schedule", async () => {
    const push = makePushStub();
    const scheduled: Array<() => Promise<void>> = [];
    const sendPersonal = createPushPersonalNotifications({
      push,
      schedule: (task) => scheduled.push(task),
    });

    const sharedDraft = {
      type: "DEPARTURE_CANCELLED",
      title: "Salida cancelada",
      body: "Salida cancelada (Falla mecánica). Se reembolsaron $15.00 MXN a tu monedero.",
    };
    const incidentDraft = {
      type: NOTIFICATION_TYPES.INCIDENT_REASSIGNED,
      title: "Reasignación prioritaria por incidente",
      body: "Se reportó un incidente (Falla). Tu lugar #2 fue reasignado.",
    };

    const items: PersonalNotification[] = [
      { userId: "user-1", draft: sharedDraft },
      { userId: "user-2", draft: sharedDraft },
      { userId: "user-1", draft: sharedDraft },
      { userId: "user-3", draft: incidentDraft },
    ];

    await sendPersonal(items);

    expect(scheduled).toHaveLength(1);
    expect(push.sendToUsers).not.toHaveBeenCalled();

    await scheduled[0]!();

    expect(push.sendToUsers).toHaveBeenCalledTimes(2);
    expect(push.sendToUsers).toHaveBeenNthCalledWith(
      1,
      ["user-1", "user-2"],
      {
        title: sharedDraft.title,
        body: sharedDraft.body,
        url: "/pasajero/saldo",
        tag: "DEPARTURE_CANCELLED",
      },
      undefined,
    );
    expect(push.sendToUsers).toHaveBeenNthCalledWith(
      2,
      ["user-3"],
      {
        title: incidentDraft.title,
        body: incidentDraft.body,
        url: "/pasajero/notificaciones",
        tag: NOTIFICATION_TYPES.INCIDENT_REASSIGNED,
      },
      undefined,
    );
  });

  it("no programa ni envía nada cuando la lista está vacía", async () => {
    const push = makePushStub();
    const schedule = vi.fn();
    const sendPersonal = createPushPersonalNotifications({ push, schedule });

    await sendPersonal([]);

    expect(schedule).not.toHaveBeenCalled();
    expect(push.sendToUsers).not.toHaveBeenCalled();
  });

  it("nunca lanza si falla sendToUsers o schedule y continúa con los demás lotes", async () => {
    const push: PushSender = {
      sendToUsers: vi
        .fn()
        .mockRejectedValueOnce(new Error("Push down"))
        .mockResolvedValueOnce(undefined),
      sendToEnabledPassengers: vi.fn().mockResolvedValue(undefined),
    };
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const sendPersonal = createPushPersonalNotifications({ push });
    const items: PersonalNotification[] = [
      {
        userId: "user-a",
        draft: buildRechargeCreditedNotification({
          amountCents: 5000,
          method: "ONLINE",
          balanceAfterCents: 10000,
        }),
      },
      {
        userId: "user-b",
        draft: buildBoardingCancelledRefundNotification({
          refundAmountCents: 1500,
          reason: "Error de captura",
        }),
      },
    ];

    await expect(sendPersonal(items)).resolves.toBeUndefined();
    expect(push.sendToUsers).toHaveBeenCalledTimes(2);
    expect(errorSpy).toHaveBeenCalledOnce();
    const logged = errorSpy.mock.calls[0]!.join(" ");
    expect(logged).not.toContain("user-a");
    expect(logged).not.toContain("Error de captura");

    const throwingSchedule = createPushPersonalNotifications({
      push,
      schedule: () => {
        throw new Error("schedule unavailable");
      },
    });
    await expect(throwingSchedule(items)).resolves.toBeUndefined();
    errorSpy.mockRestore();
  });
});
