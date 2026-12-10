import { describe, expect, it } from "vitest";

import { InputError } from "@/application/shared/input-error";
import { NOTIFICATION_TYPES } from "@/domain/notifications/notification";
import { DomainError } from "@/domain/shared/domain-error";

import { createCancelMyTickets } from "./cancel-my-tickets";
import type {
  LockedPassengerSale,
  LockedPassengerSaleBoarding,
  PassengerCancellationStore,
} from "./ports";

const SALE_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_SALE_ID = "22222222-2222-4222-8222-222222222222";
const PASSENGER_ID = "33333333-3333-4333-8333-333333333333";
const NOW = new Date("2026-12-09T15:00:00.000Z");

class InMemoryPassengerCancellationStore implements PassengerCancellationStore<"tx"> {
  sale: (LockedPassengerSale & { passengerId: string }) | null = {
    saleId: SALE_ID,
    passengerId: PASSENGER_ID,
    departureId: "dep-1",
    vesselKind: "BOAT",
    departureStatus: "BOARDING",
    occupiedSeats: 3,
    boardings: [
      { id: "b-1", seatNumber: 1, amountCents: 500, fareCategory: "STUDENT", status: "BOARDED" },
      { id: "b-2", seatNumber: 2, amountCents: 1000, fareCategory: "GENERAL", status: "BOARDED" },
      { id: "b-3", seatNumber: 3, amountCents: 1000, fareCategory: "GENERAL", status: "BOARDED" },
    ],
  };

  walletRefunds: Array<{ passengerId: string; amountCents: number; saleId: string }> = [];
  vehicleSpacesFreed: string[] = [];
  cancelledCalls: Array<{
    tickets: LockedPassengerSaleBoarding[];
    refund: boolean;
    cancelReason: string;
    notificationType: string;
    notificationBody: string;
  }> = [];
  concurrentFailures = 0;
  runs = 0;

  async run<T>(work: (tx: "tx") => Promise<T>): Promise<T> {
    this.runs++;
    if (this.concurrentFailures > 0) {
      this.concurrentFailures--;
      throw new DomainError("CONCURRENT_UPDATE", "El saldo cambió.");
    }
    return work("tx");
  }

  async lockSaleForPassengerCancellation(_tx: "tx", saleId: string, passengerId: string) {
    if (!this.sale || this.sale.saleId !== saleId || this.sale.passengerId !== passengerId) {
      return null;
    }
    return {
      ...this.sale,
      boardings: this.sale.boardings.map((b) => ({ ...b })),
    };
  }

  async cancelPassengerTickets(
    _tx: "tx",
    input: Parameters<PassengerCancellationStore<"tx">["cancelPassengerTickets"]>[1],
  ) {
    const ids = new Set(input.tickets.map((t) => t.id));
    if (this.sale) {
      this.sale.boardings = this.sale.boardings.map((b) =>
        ids.has(b.id) ? { ...b, status: "CANCELLED" } : b,
      );
      this.sale.occupiedSeats -= input.tickets.length;
    }
    if (input.refund) {
      const bySale = new Map<string, number>();
      for (const ticket of input.tickets) {
        const sid = ticket.saleId ?? input.saleId;
        bySale.set(sid, (bySale.get(sid) ?? 0) + ticket.amountCents);
      }
      for (const [sid, amountCents] of bySale) {
        this.walletRefunds.push({
          passengerId: input.passengerId,
          amountCents,
          saleId: sid,
        });
      }
    }
    for (const ticket of input.tickets) {
      if (ticket.vehicleSpace) {
        this.vehicleSpacesFreed.push(ticket.vehicleSpace);
      }
    }
    this.cancelledCalls.push({
      tickets: input.tickets,
      refund: input.refund,
      cancelReason: input.cancelReason,
      notificationType: input.notificationDraft.type,
      notificationBody: input.notificationDraft.body,
    });
    return {
      notifications: [{ userId: input.passengerId, draft: input.notificationDraft }],
    };
  }
}

async function errorOf(promise: Promise<unknown>): Promise<DomainError> {
  try {
    await promise;
  } catch (err) {
    if (err instanceof DomainError) return err;
    throw err;
  }
  throw new Error("Se esperaba DomainError");
}

describe("createCancelMyTickets", () => {
  it("cancela primero el boleto más barato (descuento) y reembolsa en BOARDING", async () => {
    const store = new InMemoryPassengerCancellationStore();
    const cancel = createCancelMyTickets({ store, clock: { now: () => NOW } });

    const result = await cancel({ saleId: SALE_ID, count: 1 }, PASSENGER_ID);

    expect(result).toMatchObject({
      cancelledCount: 1,
      refundCents: 500,
      seats: [1],
      remainingCount: 2,
    });
    expect(store.walletRefunds).toEqual([
      { passengerId: PASSENGER_ID, amountCents: 500, saleId: SALE_ID },
    ]);
    expect(store.sale?.occupiedSeats).toBe(2);
    expect(store.cancelledCalls[0]?.notificationType).toBe(
      NOTIFICATION_TYPES.PASSENGER_TICKETS_CANCELLED,
    );
  });

  it("cancela sin reembolso cuando la salida está en BOARDING_CLOSED", async () => {
    const store = new InMemoryPassengerCancellationStore();
    store.sale!.departureStatus = "BOARDING_CLOSED";
    const cancel = createCancelMyTickets({ store, clock: { now: () => NOW } });

    const result = await cancel({ saleId: SALE_ID, count: 2 }, PASSENGER_ID);

    expect(result).toMatchObject({
      cancelledCount: 2,
      refundCents: 0,
      seats: [1, 3],
      remainingCount: 1,
    });
    expect(store.walletRefunds).toHaveLength(0);
    expect(store.sale?.occupiedSeats).toBe(1);
    expect(store.cancelledCalls[0]?.cancelReason).toContain("sin reembolso");
  });

  it("rechaza con SALE_NOT_FOUND cuando la venta es de otro pasajero", async () => {
    const store = new InMemoryPassengerCancellationStore();
    const cancel = createCancelMyTickets({ store, clock: { now: () => NOW } });

    const err = await errorOf(cancel({ saleId: OTHER_SALE_ID, count: 1 }, PASSENGER_ID));
    expect(err.code).toBe("SALE_NOT_FOUND");
  });

  it("en transbordador abordando cancela sin reembolso, más baratos primero y libera espacio de vehículo", async () => {
    const store = new InMemoryPassengerCancellationStore();
    store.sale = {
      saleId: SALE_ID,
      passengerId: PASSENGER_ID,
      departureId: "dep-ferry",
      vesselKind: "FERRY",
      departureStatus: "BOARDING",
      occupiedSeats: 2,
      boardings: [
        {
          id: "b-veh",
          seatNumber: 1,
          amountCents: 6000,
          fareCategory: "VEHICLE",
          status: "BOARDED",
          vehicleSpace: "CAR",
        },
        {
          id: "b-ped",
          seatNumber: 2,
          amountCents: 200,
          fareCategory: "PEDESTRIAN",
          status: "BOARDED",
          vehicleSpace: null,
        },
      ],
    };
    const cancel = createCancelMyTickets({ store, clock: { now: () => NOW } });

    const first = await cancel({ saleId: SALE_ID, count: 1 }, PASSENGER_ID);
    expect(first).toMatchObject({
      vesselKind: "FERRY",
      cancelledCount: 1,
      refundCents: 0,
      seats: [2],
      remainingCount: 1,
    });
    expect(store.walletRefunds).toHaveLength(0);
    expect(store.vehicleSpacesFreed).toEqual([]);
    expect(store.sale.occupiedSeats).toBe(1);
    expect(store.cancelledCalls[0]?.notificationBody).toContain(
      "En el transbordador no hay reembolso.",
    );

    const second = await cancel({ saleId: SALE_ID, count: 1 }, PASSENGER_ID);
    expect(second).toMatchObject({
      vesselKind: "FERRY",
      cancelledCount: 1,
      refundCents: 0,
      seats: [1],
      remainingCount: 0,
    });
    expect(store.walletRefunds).toHaveLength(0);
    expect(store.vehicleSpacesFreed).toEqual(["CAR"]);
    expect(store.sale.occupiedSeats).toBe(0);
  });

  it("rechaza transbordador con abordaje cerrado con FERRY_ONLY_WHILE_BOARDING", async () => {
    const store = new InMemoryPassengerCancellationStore();
    store.sale!.vesselKind = "FERRY";
    store.sale!.departureStatus = "BOARDING_CLOSED";
    const cancel = createCancelMyTickets({ store, clock: { now: () => NOW } });

    const err = await errorOf(cancel({ saleId: SALE_ID, count: 1 }, PASSENGER_ID));
    expect(err.code).toBe("FERRY_ONLY_WHILE_BOARDING");
    expect(store.walletRefunds).toHaveLength(0);
  });

  it("rechaza salidas IN_TRANSIT con DEPARTURE_ALREADY_STARTED", async () => {
    const store = new InMemoryPassengerCancellationStore();
    store.sale!.departureStatus = "IN_TRANSIT";
    const cancel = createCancelMyTickets({ store, clock: { now: () => NOW } });

    const err = await errorOf(cancel({ saleId: SALE_ID, count: 1 }, PASSENGER_ID));
    expect(err.code).toBe("DEPARTURE_ALREADY_STARTED");
  });

  it("rechaza si count supera los boletos activos", async () => {
    const store = new InMemoryPassengerCancellationStore();
    const cancel = createCancelMyTickets({ store, clock: { now: () => NOW } });

    const err = await errorOf(cancel({ saleId: SALE_ID, count: 4 }, PASSENGER_ID));
    expect(err.code).toBe("INVALID_TICKET_COUNT");
  });

  it("valida entrada con Zod (count fuera de 1..5)", async () => {
    const store = new InMemoryPassengerCancellationStore();
    const cancel = createCancelMyTickets({ store, clock: { now: () => NOW } });

    await expect(cancel({ saleId: SALE_ID, count: 6 }, PASSENGER_ID)).rejects.toBeInstanceOf(
      InputError,
    );
  });

  it("reintenta ante CONCURRENT_UPDATE del monedero", async () => {
    const store = new InMemoryPassengerCancellationStore();
    store.concurrentFailures = 1;
    const cancel = createCancelMyTickets({ store, clock: { now: () => NOW } });

    const result = await cancel({ saleId: SALE_ID, count: 1 }, PASSENGER_ID);
    expect(result.cancelledCount).toBe(1);
    expect(store.runs).toBe(2);
  });

  it("cancela boletos de varias ventas de la misma salida reembolsando a cada venta", async () => {
    const store = new InMemoryPassengerCancellationStore();
    store.sale = {
      saleId: SALE_ID,
      passengerId: PASSENGER_ID,
      departureId: "dep-1",
      vesselKind: "BOAT",
      departureStatus: "BOARDING",
      occupiedSeats: 4,
      boardings: [
        {
          id: "b-1",
          saleId: SALE_ID,
          seatNumber: 1,
          amountCents: 500,
          fareCategory: "STUDENT",
          status: "BOARDED",
        },
        {
          id: "b-2",
          saleId: SALE_ID,
          seatNumber: 2,
          amountCents: 1000,
          fareCategory: "GENERAL",
          status: "BOARDED",
        },
        {
          id: "b-3",
          saleId: OTHER_SALE_ID,
          seatNumber: 3,
          amountCents: 1000,
          fareCategory: "GENERAL",
          status: "BOARDED",
        },
        {
          id: "b-4",
          saleId: OTHER_SALE_ID,
          seatNumber: 4,
          amountCents: 1000,
          fareCategory: "GENERAL",
          status: "BOARDED",
        },
      ],
    };
    const cancel = createCancelMyTickets({ store, clock: { now: () => NOW } });

    const result = await cancel({ saleId: SALE_ID, count: 2 }, PASSENGER_ID);

    expect(result).toMatchObject({
      cancelledCount: 2,
      refundCents: 1500,
      seats: [1, 4],
      remainingCount: 2,
    });
    expect(store.walletRefunds).toEqual([
      { passengerId: PASSENGER_ID, amountCents: 500, saleId: SALE_ID },
      { passengerId: PASSENGER_ID, amountCents: 1000, saleId: OTHER_SALE_ID },
    ]);
  });
});
