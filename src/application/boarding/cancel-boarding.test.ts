import { beforeEach, describe, expect, it } from "vitest";

import type { LockedBoardingCancellation } from "@/application/boarding/ports";
import {
  NOTIFICATION_TYPES,
  type NotificationDraft,
  type PersonalNotification,
} from "@/domain/notifications/notification";
import { Money } from "@/domain/shared/money";

import { createCancelBoarding } from "./cancel-boarding";
import type { BoardingCancellationStore } from "./ports";

const BOARDING_ID = "11111111-1111-4111-8111-111111111111";
const NOW = new Date("2026-11-27T18:00:00.000Z");
const ACTOR = { adminId: "admin-1", dockId: "dock-1", deviceId: "device-1" };

class MemoryCancellationStore implements BoardingCancellationStore<"tx"> {
  boarding: LockedBoardingCancellation = {
    boardingId: BOARDING_ID,
    departureId: "departure-1",
    vesselKind: "BOAT",
    departureStatus: "BOARDING",
    occupiedSeats: 2,
    passengerCapacity: 10,
    boardingStatus: "BOARDED",
    passengerId: "passenger-1",
    saleId: "sale-1",
    paymentMethod: "BALANCE",
    cashShiftId: null,
    seatNumber: 2,
    vehicleTypeId: null,
    vehicleSpace: null,
    amount: Money.fromPesos("12.50"),
    fareCategory: "GENERAL",
  };
  occupiedSeats = 2;
  vehicleSpacesFreed: string[] = [];
  cancelled = false;
  notificationsEnabled = true;
  walletRefunds: Array<{ passengerId: string | null; amountCents: number }> = [];
  cashRefunds: number[] = [];
  savedNotifications: PersonalNotification[] = [];

  async run<T>(work: (tx: "tx") => Promise<T>): Promise<T> {
    const snapshot = {
      boarding: { ...this.boarding },
      occupiedSeats: this.occupiedSeats,
      vehicleSpacesFreed: [...this.vehicleSpacesFreed],
      cancelled: this.cancelled,
      walletRefunds: [...this.walletRefunds],
      cashRefunds: [...this.cashRefunds],
      savedNotifications: [...this.savedNotifications],
    };
    try {
      return await work("tx");
    } catch (error) {
      this.boarding = snapshot.boarding;
      this.occupiedSeats = snapshot.occupiedSeats;
      this.vehicleSpacesFreed = snapshot.vehicleSpacesFreed;
      this.cancelled = snapshot.cancelled;
      this.walletRefunds = snapshot.walletRefunds;
      this.cashRefunds = snapshot.cashRefunds;
      this.savedNotifications = snapshot.savedNotifications;
      throw error;
    }
  }

  async lockBoardingForCancellation(_tx: "tx", _dockId: string, boardingId: string) {
    return boardingId === this.boarding.boardingId ? { ...this.boarding } : null;
  }

  async cancelBoarding(
    _tx: "tx",
    input: {
      boarding: LockedBoardingCancellation;
      reason: string;
      refund: boolean;
      notificationDraft?: NotificationDraft | null;
    },
  ): Promise<{ notifications: PersonalNotification[] }> {
    this.cancelled = true;
    this.boarding.boardingStatus = "CANCELLED";
    this.occupiedSeats -= 1;
    if (input.boarding.vehicleSpace) {
      this.vehicleSpacesFreed.push(input.boarding.vehicleSpace);
    }
    const notifications: PersonalNotification[] = [];
    if (input.refund && input.boarding.paymentMethod === "BALANCE") {
      this.walletRefunds.push({
        passengerId: input.boarding.passengerId,
        amountCents: input.boarding.amount.cents,
      });
    } else if (input.refund && input.boarding.paymentMethod === "CASH") {
      this.cashRefunds.push(input.boarding.amount.cents);
    }
    if (this.notificationsEnabled && input.boarding.passengerId && input.notificationDraft) {
      const created: PersonalNotification = {
        userId: input.boarding.passengerId,
        draft: input.notificationDraft,
      };
      this.savedNotifications.push(created);
      notifications.push(created);
    }
    return { notifications };
  }
}

let store: MemoryCancellationStore;
let cancel: ReturnType<typeof createCancelBoarding<"tx">>;

function setup() {
  store = new MemoryCancellationStore();
  cancel = createCancelBoarding({ store, clock: { now: () => NOW } });
}

describe("cancelar abordaje", () => {
  beforeEach(setup);

  it("marca cancelado, libera el lugar y devuelve exactamente el pago al saldo", async () => {
    const result = await cancel({ boardingId: BOARDING_ID, reason: "Error de captura" }, ACTOR);

    expect(result).toMatchObject({
      seatNumber: 2,
      amountCents: 1250,
      paymentMethod: "BALANCE",
      reason: "Error de captura",
    });
    expect(store.cancelled).toBe(true);
    expect(store.occupiedSeats).toBe(1);
    expect(store.walletRefunds).toEqual([{ passengerId: "passenger-1", amountCents: 1250 }]);
    expect(store.cashRefunds).toEqual([]);
    expect(result.notifications).toEqual([
      {
        userId: "passenger-1",
        draft: {
          type: NOTIFICATION_TYPES.BOARDING_CANCELLED_REFUND,
          title: "Boleto cancelado con reembolso",
          body: "Se reembolsaron $12.50 MXN a tu monedero. Motivo: Error de captura.",
        },
      },
    ]);
    expect(result.notifications[0]?.draft.body).not.toContain("admin-1");
  });

  it("no crea ni devuelve notificación cuando el pasajero tiene notificaciones desactivadas", async () => {
    store.notificationsEnabled = false;

    const result = await cancel({ boardingId: BOARDING_ID, reason: "Error de captura" }, ACTOR);

    expect(store.walletRefunds).toEqual([{ passengerId: "passenger-1", amountCents: 1250 }]);
    expect(store.savedNotifications).toEqual([]);
    expect(result.notifications).toEqual([]);
  });

  it("registra una devolución en efectivo contra el turno asociado sin crear notificación", async () => {
    store.boarding.paymentMethod = "CASH";
    store.boarding.passengerId = null;
    store.boarding.cashShiftId = "cash-shift-1";

    const result = await cancel({ boardingId: BOARDING_ID, reason: "Venta duplicada" }, ACTOR);

    expect(store.cashRefunds).toEqual([1250]);
    expect(store.walletRefunds).toEqual([]);
    expect(store.savedNotifications).toEqual([]);
    expect(result.notifications).toEqual([]);
    expect(store.occupiedSeats).toBe(1);
  });

  it("no cancela ni reembolsa si el viaje ya inició", async () => {
    store.boarding.departureStatus = "IN_TRANSIT";

    await expect(cancel({ boardingId: BOARDING_ID, reason: "Error" }, ACTOR)).rejects.toThrow(
      "No se puede cancelar un abordaje",
    );

    expect(store.cancelled).toBe(false);
    expect(store.occupiedSeats).toBe(2);
    expect(store.walletRefunds).toEqual([]);
  });

  it("exige un motivo no vacío", async () => {
    await expect(cancel({ boardingId: BOARDING_ID, reason: "   " }, ACTOR)).rejects.toMatchObject({
      fieldErrors: { reason: "Escribe el motivo de la cancelación." },
    });
    expect(store.cancelled).toBe(false);
  });

  it("una segunda solicitud no repite la devolución", async () => {
    await cancel({ boardingId: BOARDING_ID, reason: "Error" }, ACTOR);

    await expect(cancel({ boardingId: BOARDING_ID, reason: "Otra vez" }, ACTOR)).rejects.toThrow(
      "ya fue cancelado",
    );

    expect(store.walletRefunds).toEqual([{ passengerId: "passenger-1", amountCents: 1250 }]);
    expect(store.occupiedSeats).toBe(1);
  });

  it("al cancelar un boleto de acompañante pagado con saldo, reembolsa al titular de la venta", async () => {
    // En Prisma, lockBoardingForCancellation devuelve COALESCE(b.passenger_id, s.passenger_id)
    // para que el boleto del acompañante (passenger_id nulo en boardings) reembolse al titular.
    store.boarding = {
      ...store.boarding,
      boardingId: BOARDING_ID,
      passengerId: "titular-qr-1",
      seatNumber: 3,
      amount: Money.fromPesos("10.00"),
      paymentMethod: "BALANCE",
      fareCategory: "GENERAL",
    };

    const result = await cancel(
      { boardingId: BOARDING_ID, reason: "Acompañante no abordó" },
      ACTOR,
    );

    expect(result).toMatchObject({
      seatNumber: 3,
      amountCents: 1000,
      paymentMethod: "BALANCE",
    });
    expect(store.walletRefunds).toEqual([{ passengerId: "titular-qr-1", amountCents: 1000 }]);
    expect(result.notifications).toEqual([
      {
        userId: "titular-qr-1",
        draft: {
          type: NOTIFICATION_TYPES.BOARDING_CANCELLED_REFUND,
          title: "Boleto cancelado con reembolso",
          body: "Se reembolsaron $10.00 MXN a tu monedero. Motivo: Acompañante no abordó.",
        },
      },
    ]);
    expect(store.occupiedSeats).toBe(1);
  });

  it("en salida QUEUED (apartado) cancela con devolución al saldo", async () => {
    store.boarding.departureStatus = "QUEUED";

    const result = await cancel({ boardingId: BOARDING_ID, reason: "Pasajero desistió" }, ACTOR);

    expect(result).toMatchObject({
      refunded: true,
      refundMethod: "BALANCE",
      refundedAmountCents: 1250,
    });
    expect(store.walletRefunds).toEqual([{ passengerId: "passenger-1", amountCents: 1250 }]);
    expect(store.occupiedSeats).toBe(1);
  });

  it("en salida BOARDING_CLOSED cancela sin devolución y notifica al pasajero", async () => {
    store.boarding.departureStatus = "BOARDING_CLOSED";

    const result = await cancel(
      { boardingId: BOARDING_ID, reason: "Se bajó antes de zarpar" },
      ACTOR,
    );

    expect(result).toMatchObject({
      refunded: false,
      refundMethod: "NONE",
      refundedAmountCents: 0,
    });
    expect(store.walletRefunds).toEqual([]);
    expect(store.cashRefunds).toEqual([]);
    expect(store.occupiedSeats).toBe(1);
    expect(result.notifications).toEqual([
      {
        userId: "passenger-1",
        draft: {
          type: NOTIFICATION_TYPES.BOARDING_CANCELLED_REFUND,
          title: "Boleto cancelado",
          body: "Tu boleto fue cancelado en taquilla. No hubo reembolso porque el abordaje ya estaba cerrado. Motivo: Se bajó antes de zarpar.",
        },
      },
    ]);
  });

  it("en salida BOARDING_CLOSED con pago en efectivo cancela sin devolución ni salida de caja", async () => {
    store.boarding.departureStatus = "BOARDING_CLOSED";
    store.boarding.paymentMethod = "CASH";
    store.boarding.passengerId = null;

    const result = await cancel({ boardingId: BOARDING_ID, reason: "Pasajero se bajó" }, ACTOR);

    expect(result).toMatchObject({
      refunded: false,
      refundMethod: "NONE",
      refundedAmountCents: 0,
    });
    expect(store.cashRefunds).toEqual([]);
    expect(store.walletRefunds).toEqual([]);
    expect(result.notifications).toEqual([]);
    expect(store.occupiedSeats).toBe(1);
  });

  it("en transbordador BOARDING con saldo y vehículo cancela sin reembolso, libera espacio y notifica", async () => {
    store.boarding.vesselKind = "FERRY";
    store.boarding.departureStatus = "BOARDING";
    store.boarding.fareCategory = "VEHICLE";
    store.boarding.vehicleTypeId = 1;
    store.boarding.vehicleSpace = "CAR";
    store.boarding.amount = Money.fromPesos("60.00");

    const result = await cancel({ boardingId: BOARDING_ID, reason: "Pasajero desistió" }, ACTOR);

    expect(result).toMatchObject({
      vesselKind: "FERRY",
      refunded: false,
      refundMethod: "NONE",
      refundedAmountCents: 0,
    });
    expect(store.walletRefunds).toEqual([]);
    expect(store.cashRefunds).toEqual([]);
    expect(store.occupiedSeats).toBe(1);
    expect(store.vehicleSpacesFreed).toEqual(["CAR"]);
    expect(result.notifications).toEqual([
      {
        userId: "passenger-1",
        draft: {
          type: NOTIFICATION_TYPES.BOARDING_CANCELLED_REFUND,
          title: "Boleto cancelado",
          body: "Tu boleto fue cancelado en taquilla. En el transbordador no hay reembolso. Motivo: Pasajero desistió.",
        },
      },
    ]);
  });

  it("en transbordador BOARDING con pago en efectivo cancela sin devolución en caja", async () => {
    store.boarding.vesselKind = "FERRY";
    store.boarding.departureStatus = "BOARDING";
    store.boarding.paymentMethod = "CASH";
    store.boarding.passengerId = null;
    store.boarding.amount = Money.fromPesos("60.00");

    const result = await cancel({ boardingId: BOARDING_ID, reason: "Error de captura" }, ACTOR);

    expect(result).toMatchObject({
      vesselKind: "FERRY",
      refunded: false,
      refundMethod: "NONE",
      refundedAmountCents: 0,
    });
    expect(store.cashRefunds).toEqual([]);
    expect(store.walletRefunds).toEqual([]);
    expect(store.occupiedSeats).toBe(1);
  });

  it("en transbordador BOARDING_CLOSED rechaza cancelar con FERRY_ONLY_WHILE_BOARDING", async () => {
    store.boarding.vesselKind = "FERRY";
    store.boarding.departureStatus = "BOARDING_CLOSED";

    await expect(
      cancel({ boardingId: BOARDING_ID, reason: "Se bajó" }, ACTOR),
    ).rejects.toMatchObject({
      code: "FERRY_ONLY_WHILE_BOARDING",
    });
    expect(store.cancelled).toBe(false);
    expect(store.occupiedSeats).toBe(2);
  });
});
