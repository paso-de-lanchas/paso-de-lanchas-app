import { describe, expect, it } from "vitest";

import {
  buildRechargeCreditedNotification,
  buildServiceAnnouncementNotification,
  buildTripCancelledRefundNotification,
  getNotificationCategoryLabel,
  NOTIFICATION_TYPES,
  type NotificationItem,
  partitionNotifications,
  serializeNotifications,
} from "./notification";

describe("dominio de notificaciones", () => {
  it("construye el mensaje de recarga acreditada en efectivo y en línea (RF-106)", () => {
    const cash = buildRechargeCreditedNotification({
      amountCents: 15000,
      method: "CASH",
      balanceAfterCents: 20050,
    });
    expect(cash.type).toBe(NOTIFICATION_TYPES.RECHARGE_CREDITED);
    expect(cash.title).toBe("Recarga acreditada");
    expect(cash.body).toContain("$150.00 MXN");
    expect(cash.body).toContain("en taquilla");
    expect(cash.body).toContain("$200.50 MXN");

    const online = buildRechargeCreditedNotification({
      amountCents: 5000,
      method: "ONLINE",
      balanceAfterCents: 5000,
    });
    expect(online.body).toContain("en línea");
  });

  it("construye notificaciones de aviso publicado y servicio suspendido con o sin muelle (RF-107)", () => {
    const dockAnnouncement = buildServiceAnnouncementNotification({
      title: "Horario extendido",
      message: "Hoy habrá cruces hasta las 23:00 h.",
      dockName: "Coatzacoalcos",
    });
    expect(dockAnnouncement.type).toBe(NOTIFICATION_TYPES.SERVICE_ANNOUNCEMENT);
    expect(dockAnnouncement.title).toBe("[Coatzacoalcos] Horario extendido");

    const generalAnnouncement = buildServiceAnnouncementNotification({
      title: "Tarifas vigentes",
      message: "Consulta los horarios actualizados.",
    });
    expect(generalAnnouncement.type).toBe(NOTIFICATION_TYPES.SERVICE_ANNOUNCEMENT);
    expect(generalAnnouncement.title).toBe("Tarifas vigentes");

    const suspended = buildServiceAnnouncementNotification({
      title: "Norte fuerte",
      message: "Puerto cerrado por Capitanía.",
      suspended: true,
    });
    expect(suspended.type).toBe(NOTIFICATION_TYPES.SERVICE_SUSPENDED);
    expect(suspended.title).toBe("Servicio suspendido: Norte fuerte");
  });

  it("construye la notificación de salida cancelada con y sin motivo (RF-108)", () => {
    const withReason = buildTripCancelledRefundNotification({
      originDockName: "Coatzacoalcos",
      destinationDockName: "Villa Allende",
      refundAmountCents: 1500,
      reason: "Falla mecánica",
    });
    expect(withReason.type).toBe(NOTIFICATION_TYPES.TRIP_CANCELLED_REFUND);
    expect(withReason.body).toContain("Coatzacoalcos → Villa Allende");
    expect(withReason.body).toContain("$15.00 MXN");
    expect(withReason.body).toContain("Falla mecánica");

    const withoutReason = buildTripCancelledRefundNotification({
      originDockName: "Villa Allende",
      destinationDockName: "Coatzacoalcos",
      refundAmountCents: 3000,
      reason: null,
    });
    expect(withoutReason.body).toContain("$30.00 MXN");
    expect(withoutReason.body).not.toContain("Motivo:");
  });

  it("devuelve etiquetas de categoría incluso para tipos creados por otros módulos", () => {
    expect(getNotificationCategoryLabel("RECHARGE_CREDITED")).toBe("Saldo y recargas");
    expect(getNotificationCategoryLabel("SERVICE_ANNOUNCEMENT")).toBe("Aviso del servicio");
    expect(getNotificationCategoryLabel("SERVICE_SUSPENDED")).toBe("Suspensión de servicio");
    expect(getNotificationCategoryLabel("TRIP_CANCELLED_REFUND")).toBe("Viaje y reembolso");
    expect(getNotificationCategoryLabel("DEPARTURE_CANCELLED")).toBe("Viaje y reembolso");
    expect(getNotificationCategoryLabel("REFUND")).toBe("Viaje y reembolso");
    expect(getNotificationCategoryLabel("CUSTOM_TYPE")).toBe("Aviso");
  });

  it("separa leídas y no leídas ordenadas por fecha descendente y las serializa a JSON", () => {
    const items: NotificationItem[] = [
      {
        id: "1",
        userId: "u1",
        type: "RECHARGE_CREDITED",
        title: "Antigua no leída",
        body: "Cuerpo 1",
        readAt: null,
        createdAt: new Date("2026-11-27T10:00:00Z"),
      },
      {
        id: "2",
        userId: "u1",
        type: "SERVICE_ANNOUNCEMENT",
        title: "Leída",
        body: "Cuerpo 2",
        readAt: new Date("2026-11-27T11:05:00Z"),
        createdAt: new Date("2026-11-27T11:00:00Z"),
      },
      {
        id: "3",
        userId: "u1",
        type: "TRIP_CANCELLED_REFUND",
        title: "Reciente no leída",
        body: "Cuerpo 3",
        readAt: null,
        createdAt: new Date("2026-11-27T12:00:00Z"),
      },
    ];

    const partitioned = partitionNotifications(items);
    expect(partitioned.unreadCount).toBe(2);
    expect(partitioned.unread.map((n) => n.id)).toEqual(["3", "1"]);
    expect(partitioned.read.map((n) => n.id)).toEqual(["2"]);

    const serialized = serializeNotifications(partitioned);
    expect(serialized.unreadCount).toBe(2);
    expect(serialized.unread[0]?.readAt).toBeNull();
    expect(serialized.unread[0]?.createdAt).toBe("2026-11-27T12:00:00.000Z");
    expect(serialized.read[0]?.readAt).toBe("2026-11-27T11:05:00.000Z");
  });
});
