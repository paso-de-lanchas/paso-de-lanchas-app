import { describe, expect, it } from "vitest";

import {
  buildBoardingCancelledNoRefundNotification,
  buildBoardingCancelledRefundNotification,
  buildExtraServiceNotification,
  buildFareChangedNotification,
  buildPassengerTicketsCancelledNotification,
  buildRechargeCreditedNotification,
  buildScheduleChangedNotification,
  buildServiceAnnouncementNotification,
  buildServiceResumedNotification,
  buildTripCancelledRefundNotification,
  getNotificationCategoryLabel,
  NOTIFICATION_TYPES,
  type NotificationItem,
  partitionNotifications,
  serializeNotifications,
  toPushPayload,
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

  it("construye la notificación de boleto cancelado en taquilla con reembolso al monedero", () => {
    const withReason = buildBoardingCancelledRefundNotification({
      refundAmountCents: 1250,
      reason: "Error de captura",
    });
    expect(withReason.type).toBe(NOTIFICATION_TYPES.BOARDING_CANCELLED_REFUND);
    expect(withReason.title).toBe("Boleto cancelado con reembolso");
    expect(withReason.body).toBe(
      "Se reembolsaron $12.50 MXN a tu monedero. Motivo: Error de captura.",
    );

    const withoutReason = buildBoardingCancelledRefundNotification({
      refundAmountCents: 1000,
      reason: "   ",
    });
    expect(withoutReason.body).toBe("Se reembolsaron $10.00 MXN a tu monedero.");
  });

  it("construye notificaciones sin reembolso diferenciando lancha (abordaje cerrado) y transbordador", () => {
    const boatClosed = buildBoardingCancelledNoRefundNotification({
      reason: "Se bajó",
      vesselKind: "BOAT",
    });
    expect(boatClosed.body).toBe(
      "Tu boleto fue cancelado en taquilla. No hubo reembolso porque el abordaje ya estaba cerrado. Motivo: Se bajó.",
    );

    const ferryTicketOffice = buildBoardingCancelledNoRefundNotification({
      reason: "Pasajero desistió",
      vesselKind: "FERRY",
    });
    expect(ferryTicketOffice.body).toBe(
      "Tu boleto fue cancelado en taquilla. En el transbordador no hay reembolso. Motivo: Pasajero desistió.",
    );

    const ferryApp = buildPassengerTicketsCancelledNotification({
      count: 2,
      refundCents: null,
      vesselKind: "FERRY",
    });
    expect(ferryApp.title).toBe("Boletos cancelados");
    expect(ferryApp.body).toBe("Cancelaste 2 boletos. En el transbordador no hay reembolso.");
  });

  it("devuelve etiquetas de categoría incluso para tipos creados por otros módulos", () => {
    expect(getNotificationCategoryLabel("RECHARGE_CREDITED")).toBe("Saldo y recargas");
    expect(getNotificationCategoryLabel("SERVICE_ANNOUNCEMENT")).toBe("Aviso del servicio");
    expect(getNotificationCategoryLabel("SERVICE_SUSPENDED")).toBe("Suspensión de servicio");
    expect(getNotificationCategoryLabel("SERVICE_RESUMED")).toBe("Servicio reanudado");
    expect(getNotificationCategoryLabel("EXTRA_SERVICE")).toBe("Servicio extraordinario");
    expect(getNotificationCategoryLabel("FARE_CHANGED")).toBe("Tarifas");
    expect(getNotificationCategoryLabel("SCHEDULE_CHANGED")).toBe("Horario");
    expect(getNotificationCategoryLabel("TRIP_CANCELLED_REFUND")).toBe("Viaje y reembolso");
    expect(getNotificationCategoryLabel("BOARDING_CANCELLED_REFUND")).toBe("Viaje y reembolso");
    expect(getNotificationCategoryLabel("INCIDENT_REFUNDED")).toBe("Viaje y reembolso");
    expect(getNotificationCategoryLabel("INCIDENT_REASSIGNED")).toBe("Incidente");
    expect(getNotificationCategoryLabel("DEPARTURE_CANCELLED")).toBe("Viaje y reembolso");
    expect(getNotificationCategoryLabel("REFUND")).toBe("Viaje y reembolso");
    expect(getNotificationCategoryLabel("CUSTOM_TYPE")).toBe("Aviso");
  });

  it("construye notificaciones de reanudación y servicio extraordinario con hora de México", () => {
    const resumed = buildServiceResumedNotification({ reason: "Capitanía reabrió el puerto." });
    expect(resumed.type).toBe(NOTIFICATION_TYPES.SERVICE_RESUMED);
    expect(resumed.title).toBe("Servicio reanudado");
    expect(resumed.body).toContain("Capitanía reabrió el puerto.");
    expect(resumed.title.length).toBeLessThanOrEqual(120);

    // 2026-12-09T05:00:00Z = 23:00 hora de México (UTC-6)
    const extraOn = buildExtraServiceNotification({
      enabled: true,
      reason: "Evento en el malecón",
      endsAt: new Date("2026-12-09T05:00:00Z"),
    });
    expect(extraOn.type).toBe(NOTIFICATION_TYPES.EXTRA_SERVICE);
    expect(extraOn.title).toBe("Servicio extraordinario activo");
    expect(extraOn.body).toContain("23:00 h");
    expect(extraOn.body).toContain("Evento en el malecón");

    const extraOff = buildExtraServiceNotification({ enabled: false });
    expect(extraOff.type).toBe(NOTIFICATION_TYPES.EXTRA_SERVICE);
    expect(extraOff.title).toBe("Fin de servicio extraordinario");
    expect(extraOff.body).toContain("horario habitual");
  });

  it("construye notificación de cambio de tarifa con monto anterior → nuevo y vigencia futura", () => {
    const immediate = buildFareChangedNotification({
      vesselKind: "BOAT",
      category: "GENERAL",
      previousAmountCents: 1500,
      newAmountCents: 1800,
      validFrom: new Date("2026-12-08T12:00:00Z"),
      now: new Date("2026-12-08T12:00:00Z"),
    });
    expect(immediate.type).toBe(NOTIFICATION_TYPES.FARE_CHANGED);
    expect(immediate.title).toBe("Cambio de tarifa: Lancha (General)");
    expect(immediate.body).toContain("$15.00 MXN → $18.00 MXN");
    expect(immediate.body).toContain("Ya está vigente.");

    const futureVehicle = buildFareChangedNotification({
      vesselKind: "FERRY",
      category: "VEHICLE",
      vehicleTypeName: "Automóvil",
      previousAmountCents: 12000,
      newAmountCents: 13500,
      validFrom: new Date("2026-12-15T14:00:00Z"),
      now: new Date("2026-12-08T12:00:00Z"),
    });
    expect(futureVehicle.title).toBe("Cambio de tarifa: Transbordador (Automóvil)");
    expect(futureVehicle.body).toContain("$120.00 MXN → $135.00 MXN");
    expect(futureVehicle.body).toContain("Entra en vigor el");
    expect(futureVehicle.body).toContain("hora de México");
  });

  it("construye notificación de cambio de horario semanal resumiendo días iguales", () => {
    const uniform = buildScheduleChangedNotification({
      dockName: "Coatzacoalcos",
      hours: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
        weekday,
        opensAt: "06:00",
        closesAt: "22:00",
      })),
    });
    expect(uniform.type).toBe(NOTIFICATION_TYPES.SCHEDULE_CHANGED);
    expect(uniform.title).toBe("Cambio de horario · Muelle Coatzacoalcos");
    expect(uniform.body).toContain("Todos los días de 06:00–22:00 h.");

    const mixed = buildScheduleChangedNotification({
      dockName: "Villa Allende",
      hours: [
        { weekday: 1, opensAt: "06:00", closesAt: "21:00" },
        { weekday: 2, opensAt: "06:00", closesAt: "21:00" },
        { weekday: 3, opensAt: "06:00", closesAt: "21:00" },
        { weekday: 4, opensAt: "06:00", closesAt: "21:00" },
        { weekday: 5, opensAt: "06:00", closesAt: "21:00" },
        { weekday: 6, opensAt: "07:00", closesAt: "22:00" },
        { weekday: 0, opensAt: "07:00", closesAt: "22:00" },
      ],
    });
    expect(mixed.body).toContain("Lun–Vie 06:00–21:00");
    expect(mixed.body).toContain("Sáb–Dom 07:00–22:00");
  });

  it("genera payload push JSON <= 3 KB recortando el cuerpo y saneando URLs externas", () => {
    const longDraft = {
      type: NOTIFICATION_TYPES.SERVICE_ANNOUNCEMENT,
      title: "Aviso muy importante",
      body: "Atención pasajero: ".repeat(300),
    };
    const payload = toPushPayload(longDraft, { url: "https://evil.example/phish" });
    expect(payload.url).toBe("/pasajero/notificaciones");
    expect(payload.tag).toBe(NOTIFICATION_TYPES.SERVICE_ANNOUNCEMENT);
    expect(payload.body.endsWith("…")).toBe(true);
    expect(new TextEncoder().encode(JSON.stringify(payload)).length).toBeLessThanOrEqual(3072);

    const internal = toPushPayload(
      { type: NOTIFICATION_TYPES.FARE_CHANGED, title: "Tarifa", body: "Nueva tarifa." },
      { url: "/pasajero/notificaciones" },
    );
    expect(internal.url).toBe("/pasajero/notificaciones");
    expect(internal.body).toBe("Nueva tarifa.");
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
