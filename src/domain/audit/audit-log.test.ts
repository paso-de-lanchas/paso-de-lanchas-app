import { describe, expect, it } from "vitest";

import {
  AUDIT_ACTION_LABELS,
  AUDIT_CATEGORIES,
  auditActionCategory,
  auditActionLabel,
  auditActionsForCategory,
  auditDeviceDisplay,
  mexicoDateRange,
  redactAuditDetails,
  startOfMexicoDay,
  summarizeAuditDetails,
} from "./audit-log";

describe("fechas de la bitácora en hora de México", () => {
  it("el día empieza a las 00:00 de México (06:00 UTC)", () => {
    expect(startOfMexicoDay("2026-11-27")?.toISOString()).toBe("2026-11-27T06:00:00.000Z");
  });

  it("rechaza fechas imposibles o mal escritas", () => {
    expect(startOfMexicoDay("2026-02-31")).toBeNull();
    expect(startOfMexicoDay("2026-13-01")).toBeNull();
    expect(startOfMexicoDay("27/11/2026")).toBeNull();
    expect(startOfMexicoDay("")).toBeNull();
  });

  it("'hasta' incluye todo su día (límite exclusivo al día siguiente)", () => {
    const range = mexicoDateRange("2026-11-27", "2026-11-27");
    expect(range.from?.toISOString()).toBe("2026-11-27T06:00:00.000Z");
    expect(range.toExclusive?.toISOString()).toBe("2026-11-28T06:00:00.000Z");
    // 23:59 del 27 en México todavía entra; 00:00 del 28 ya no.
    const lateNight = new Date("2026-11-28T05:59:00.000Z");
    expect(lateNight < range.toExclusive!).toBe(true);
  });

  it("sin fechas no limita", () => {
    expect(mexicoDateRange(undefined, undefined)).toEqual({});
    expect(mexicoDateRange("2026-02-31", undefined)).toEqual({});
  });
});

describe("detalle y clasificación de la bitácora", () => {
  it("oculta contraseñas, tokens y secretos en cualquier nivel", () => {
    const redacted = redactAuditDetails({
      amountCents: 1000,
      password: "x",
      nested: { passwordHash: "h", sessionToken: "t", ok: true, list: [{ qrSecret: "s" }] },
      AUTHORIZATION: "Bearer y",
    });
    expect(redacted).toEqual({
      amountCents: 1000,
      password: "[oculto]",
      nested: {
        passwordHash: "[oculto]",
        sessionToken: "[oculto]",
        ok: true,
        list: [{ qrSecret: "[oculto]" }],
      },
      AUTHORIZATION: "[oculto]",
    });
  });

  it("deja igual los valores simples y corta estructuras demasiado profundas", () => {
    expect(redactAuditDetails(null)).toBeNull();
    expect(redactAuditDetails("texto")).toBe("texto");
    expect(redactAuditDetails({ a: { b: { c: { d: { e: { f: 1 } } } } } })).toEqual({
      a: { b: { c: { d: { e: "[…]" } } } },
    });
  });

  it("traduce las acciones conocidas y deja igual las nuevas", () => {
    expect(auditActionLabel("WALLET_TOPUP_CASH")).toBe("Recarga en efectivo");
    expect(auditActionLabel("TICKET_OFFICE_CASH_REFUND")).toBe(
      "Devolución en efectivo de taquilla",
    );
    expect(auditActionLabel("TOPUP_ONLINE_CONFIRMED")).toBe("Recarga en línea confirmada");
    expect(auditActionLabel("WEBHOOK_REJECTED")).toBe("Notificación de pago rechazada");
    expect(auditActionLabel("ALGO_NUEVO")).toBe("ALGO_NUEVO");
  });

  it("clasifica TODAS las acciones registradas en una de las 4 categorías", () => {
    for (const action of Object.keys(AUDIT_ACTION_LABELS)) {
      const cat = auditActionCategory(action);
      expect(AUDIT_CATEGORIES).toContain(cat);
      expect(auditActionsForCategory(cat)).toContain(action);
    }
    expect(auditActionCategory("LOGIN_SUCCEEDED")).toBe("ACCESS");
    expect(auditActionCategory("WALLET_TOPUP_CASH")).toBe("MONEY");
    expect(auditActionCategory("TRIP_STARTED")).toBe("OPERATION");
    expect(auditActionCategory("STAFF_ACCOUNT_CREATED")).toBe("CONFIG");
    // Respaldo por prefijo para acciones futuras.
    expect(auditActionCategory("LOGIN_FUTURE_EVENT")).toBe("ACCESS");
    expect(auditActionCategory("WALLET_FUTURE_EVENT")).toBe("MONEY");
    expect(auditActionCategory("DEPARTURE_FUTURE_EVENT")).toBe("OPERATION");
    expect(auditActionCategory("SOMETHING_ELSE")).toBe("CONFIG");
  });

  it("resume detalles legibles en español y equipo", () => {
    expect(summarizeAuditDetails("LOGIN_SUCCEEDED", null)).toBe("Acceso correcto");
    expect(summarizeAuditDetails("WALLET_TOPUP_CASH", { amountCents: 2000 })).toBe("$20.00");
    expect(
      summarizeAuditDetails("STAFF_ACCOUNT_DEACTIVATED", { from: "ACTIVE", to: "INACTIVE" }),
    ).toBe("Activa → Desactivada");
    expect(summarizeAuditDetails("ACCOUNT_LOCKED", { attempts: 5 })).toBe("5 intentos fallidos");

    expect(auditDeviceDisplay({ deviceName: "Taquilla 1", action: "LOGIN_SUCCEEDED" })).toBe(
      "Taquilla 1",
    );
    expect(auditDeviceDisplay({ deviceName: null, action: "DEVICE_APPROVAL_REQUESTED" })).toBe(
      "Equipo nuevo",
    );
    expect(
      auditDeviceDisplay({ deviceName: null, action: "TRIP_STARTED", userRole: "DRIVER" }),
    ).toBe("Celular del chofer");
  });
});

describe("todas las acciones que escribe el código tienen nombre y categoría", () => {
  // Estas se veían en crudo (p. ej. "TRIP_FINISHED_RETURN_QUEUED") en la bitácora y en el inicio.
  const acciones = [
    "DRIVER_ASSIGNED_TO_VESSEL",
    "DRIVER_UNASSIGNED_FROM_VESSEL",
    "DISCOUNT_APPROVED",
    "DISCOUNT_REJECTED",
    "TRIP_FINISHED_RETURN_QUEUED",
    "INCIDENT_REPORTED",
    "SERVICE_SUSPENDED",
    "SERVICE_RESUMED",
    "EXTRA_SERVICE_ENABLED",
    "EXTRA_SERVICE_DISABLED",
    "SERVICE_CHANGE_REQUESTED",
    "SERVICE_CHANGE_REQUEST_CANCELLED",
    "SERVICE_CHANGE_ACCEPTED",
    "SERVICE_CHANGE_REJECTED",
    "DEPARTURE_BOARDING_REOPENED",
    "DEPARTURE_BOARDING_RETURNED_TO_QUEUE",
    "BOARDING_CANCELLED_BY_PASSENGER",
    "SEAT_RELEASE_REQUESTED",
    "SEAT_RELEASE_REQUEST_CANCELLED",
    "SEAT_RELEASE_CONFIRMED",
    "SEAT_RELEASE_REJECTED",
    "QUEUE_EXIT_REQUESTED",
    "QUEUE_EXIT_REQUEST_CANCELLED",
    "QUEUE_EXIT_CONFIRMED",
    "QUEUE_EXIT_REJECTED",
    "QR_BOARDING_RESERVED_NEXT",
    "SIGNED_OUT_EVERYWHERE",
  ];
  it.each(acciones)("%s tiene nombre en español", (accion) => {
    expect(auditActionLabel(accion)).not.toBe(accion);
    expect(AUDIT_ACTION_LABELS[accion]).toBeTruthy();
  });
});
