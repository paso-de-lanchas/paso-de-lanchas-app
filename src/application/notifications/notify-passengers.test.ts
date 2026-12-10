import { describe, expect, it, vi } from "vitest";

import {
  buildServiceAnnouncementNotification,
  NOTIFICATION_TYPES,
  type NotificationItem,
} from "@/domain/notifications/notification";

import { createNotifyPassengers } from "./notify-passengers";
import type { NotificationRepository, PushSender } from "./ports";

function makeRepoStub(count = 3): NotificationRepository {
  return {
    isNotificationsEnabled: vi.fn().mockResolvedValue(true),
    create: vi.fn().mockResolvedValue({} as NotificationItem),
    createForEnabledPassengers: vi.fn().mockResolvedValue(count),
    listByUserId: vi.fn().mockResolvedValue([]),
    countUnreadByUserId: vi.fn().mockResolvedValue(0),
    markAsRead: vi.fn().mockResolvedValue(true),
    markAllAsRead: vi.fn().mockResolvedValue(0),
    updatePreferences: vi.fn().mockResolvedValue(true),
  };
}

describe("createNotifyPassengers", () => {
  it("crea notificaciones en bandeja y envía Web Push con prioridad normal o alta", async () => {
    const repo = makeRepoStub(5);
    const push: PushSender = {
      sendToUsers: vi.fn().mockResolvedValue(undefined),
      sendToEnabledPassengers: vi.fn().mockResolvedValue(undefined),
    };
    const fixedDate = new Date("2026-12-08T15:00:00Z");

    const notify = createNotifyPassengers({
      repo,
      push,
      clock: { now: () => fixedDate },
    });

    const suspensionDraft = buildServiceAnnouncementNotification({
      title: "Norte fuerte",
      message: "Se suspenden salidas hasta nuevo aviso.",
      suspended: true,
    });

    const created = await notify(suspensionDraft, { url: "/pasajero/notificaciones" });

    expect(created).toBe(5);
    expect(repo.createForEnabledPassengers).toHaveBeenCalledWith({
      ...suspensionDraft,
      createdAt: fixedDate,
    });
    expect(push.sendToEnabledPassengers).toHaveBeenCalledWith(
      {
        title: suspensionDraft.title,
        body: suspensionDraft.body,
        url: "/pasajero/notificaciones",
        tag: NOTIFICATION_TYPES.SERVICE_SUSPENDED,
      },
      { urgency: "high" },
    );
  });

  it("no lanza error si falla el envío Web Push y devuelve el conteo de bandeja", async () => {
    const repo = makeRepoStub(2);
    const push: PushSender = {
      sendToUsers: vi.fn().mockResolvedValue(undefined),
      sendToEnabledPassengers: vi.fn().mockRejectedValue(new Error("Push service down")),
    };
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const notify = createNotifyPassengers({ repo, push });
    const count = await notify({
      type: NOTIFICATION_TYPES.FARE_CHANGED,
      title: "Cambio de tarifa",
      body: "La tarifa general cambió.",
    });

    expect(count).toBe(2);
    expect(push.sendToEnabledPassengers).toHaveBeenCalledOnce();
    errorSpy.mockRestore();
  });

  it("omite Web Push cuando sendPush es false y difiere envío si se provee schedulePush", async () => {
    const repo = makeRepoStub(4);
    const push: PushSender = {
      sendToUsers: vi.fn().mockResolvedValue(undefined),
      sendToEnabledPassengers: vi.fn().mockResolvedValue(undefined),
    };
    const scheduled: Array<() => Promise<void>> = [];

    const notify = createNotifyPassengers({
      repo,
      push,
      schedulePush: (task) => scheduled.push(task),
    });

    await notify(
      {
        type: NOTIFICATION_TYPES.EXTRA_SERVICE,
        title: "Fin de servicio extraordinario",
        body: "Vuelve el horario habitual.",
      },
      { sendPush: false },
    );
    expect(scheduled).toHaveLength(0);
    expect(push.sendToEnabledPassengers).not.toHaveBeenCalled();

    await notify({
      type: NOTIFICATION_TYPES.SERVICE_RESUMED,
      title: "Servicio reanudado",
      body: "Se reanudan cruces.",
    });
    expect(scheduled).toHaveLength(1);
    expect(push.sendToEnabledPassengers).not.toHaveBeenCalled();

    await scheduled[0]!();
    expect(push.sendToEnabledPassengers).toHaveBeenCalledOnce();
  });
});
