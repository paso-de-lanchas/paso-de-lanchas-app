import { beforeEach, describe, expect, it } from "vitest";

import type { FareOption } from "@/domain/fares/fare-strategy";
import type { VehicleSpace } from "@/domain/fleet/vehicle-space";
import { DomainError } from "@/domain/shared/domain-error";
import { Money } from "@/domain/shared/money";

import { createPreviewTicketSale } from "./preview-ticket-sale";
import { createSellTickets } from "./sell-tickets";
import type {
  CreatedTicketOfficeSale,
  LockedDeparture,
  TicketOfficeSaleAudit,
  TicketOfficeStore,
  TicketOfficeTicketData,
} from "./ports";

const NOW = new Date("2026-11-27T18:00:00.000Z");
const ACTOR = { adminId: "admin-1", dockId: "dock-1", deviceId: "device-1" };
const GENERAL_FARE_ID = "11111111-1111-4111-8111-111111111111";
const STUDENT_FARE_ID = "22222222-2222-4222-8222-222222222222";
const VEHICLE_FARE_ID = "33333333-3333-4333-8333-333333333333";

function fare(overrides: Partial<FareOption> = {}): FareOption {
  return {
    id: GENERAL_FARE_ID,
    vesselKind: "BOAT",
    category: "GENERAL",
    vehicleTypeId: null,
    amount: Money.fromPesos("10.00"),
    validFrom: new Date("2026-11-01T00:00:00.000Z"),
    validTo: null,
    ...overrides,
  };
}

class MemoryTicketOfficeStore implements TicketOfficeStore<"tx"> {
  departure: (LockedDeparture & { dockId: string }) | null = {
    id: "departure-1",
    dockId: "dock-1",
    status: "BOARDING",
    vesselKind: "BOAT",
    vesselName: "Lancha 1",
    destinationDockName: "Villa Allende",
    passengerCapacity: 4,
    occupiedSeats: 0,
    activeSeats: [],
  };
  maxTickets = 5;
  fares: FareOption[] = [
    fare(),
    fare({ id: STUDENT_FARE_ID, category: "STUDENT", amount: Money.fromPesos("5.00") }),
  ];
  vehicleSpaces = new Map<VehicleSpace, { capacity: number; occupied: number }>();
  cashShiftChecks = 0;
  sales: Array<{ tickets: TicketOfficeTicketData[]; total: Money; audit: TicketOfficeSaleAudit }> =
    [];

  async run<T>(work: (tx: "tx") => Promise<T>): Promise<T> {
    const original = {
      departure: this.departure
        ? { ...this.departure, activeSeats: [...this.departure.activeSeats] }
        : null,
      sales: [...this.sales],
      vehicleSpaces: new Map([...this.vehicleSpaces].map(([key, value]) => [key, { ...value }])),
    };
    try {
      return await work("tx");
    } catch (error) {
      this.departure = original.departure;
      this.sales = original.sales;
      this.vehicleSpaces = original.vehicleSpaces;
      throw error;
    }
  }

  async lockBoardingDeparture(_tx: "tx", dockId: string) {
    return this.departure?.dockId === dockId
      ? { ...this.departure, activeSeats: [...this.departure.activeSeats] }
      : null;
  }

  async findBoardingDeparture(_tx: "tx", dockId: string) {
    return this.departure?.dockId === dockId
      ? { ...this.departure, activeSeats: [...this.departure.activeSeats] }
      : null;
  }

  async listFares() {
    return this.fares;
  }

  async getVehicleSpace(_tx: "tx", _departureId: string, space: VehicleSpace) {
    return this.vehicleSpaces.get(space) ?? null;
  }

  async occupySeat(
    _tx: "tx",
    input: { vehicleSpace: VehicleSpace | null; closeWhenFull: boolean },
  ) {
    this.departure!.occupiedSeats += 1;
    if (input.vehicleSpace !== null) {
      this.vehicleSpaces.get(input.vehicleSpace)!.occupied += 1;
    }
    if (input.closeWhenFull) this.departure!.status = "BOARDING_CLOSED";
    return { departureClosed: input.closeWhenFull, nextDepartureId: null };
  }

  async getMaxTicketsPerSale() {
    return this.maxTickets;
  }

  async ensureOpenCashShift() {
    this.cashShiftChecks += 1;
    return "cash-shift-1";
  }

  async createTicketOfficeSale(
    _tx: "tx",
    input: {
      tickets: TicketOfficeTicketData[];
      total: Money;
    },
    audit: TicketOfficeSaleAudit,
  ): Promise<CreatedTicketOfficeSale> {
    this.sales.push({ tickets: input.tickets, total: input.total, audit });
    if (this.departure) {
      this.departure.activeSeats.push(...input.tickets.map((t) => t.seatNumber));
    }
    return {
      saleId: `sale-${this.sales.length}`,
      tickets: input.tickets.map((ticket, index) => ({
        boardingId: `boarding-${index + 1}`,
        seatNumber: ticket.seatNumber,
        ticketCode: ticket.ticketCode,
        amount: ticket.amount,
      })),
    };
  }
}

let store: MemoryTicketOfficeStore;
let nextCode: number;
let sell: ReturnType<typeof createSellTickets<"tx">>;
let preview: ReturnType<typeof createPreviewTicketSale<"tx">>;

function setup() {
  store = new MemoryTicketOfficeStore();
  nextCode = 0;
  sell = createSellTickets({
    store,
    clock: { now: () => NOW },
    ticketCodes: { generate: () => String.fromCharCode(65 + nextCode++).repeat(12) },
  });
  preview = createPreviewTicketSale({
    store,
    clock: { now: () => NOW },
  });
}

describe("venta de boletos en taquilla", () => {
  beforeEach(setup);

  it("cobra en una venta y asigna los lugares libres más bajos con su código", async () => {
    const result = await sell(
      { tickets: [{ fareId: GENERAL_FARE_ID }, { fareId: STUDENT_FARE_ID }] },
      ACTOR,
    );

    expect(result).toMatchObject({
      totalCents: 1500,
      departureClosed: false,
      tickets: [
        { seatNumber: 1, fareCategory: "GENERAL", amountCents: 1000 },
        { seatNumber: 2, fareCategory: "STUDENT", amountCents: 500 },
      ],
    });
    expect(result.tickets.map((ticket) => ticket.ticketCode)).toEqual([
      "AAAAAAAAAAAA",
      "BBBBBBBBBBBB",
    ]);
    expect(store.sales).toHaveLength(1);
    expect(store.sales[0].audit.action).toBe("TICKET_OFFICE_SALE");
    expect(store.departure?.occupiedSeats).toBe(2);
  });

  it("no registra ninguno si la cantidad supera los lugares disponibles", async () => {
    store.departure!.passengerCapacity = 3;
    store.departure!.occupiedSeats = 2;

    await expect(
      sell({ tickets: [{ fareId: GENERAL_FARE_ID }, { fareId: STUDENT_FARE_ID }] }, ACTOR),
    ).rejects.toThrow("No hay suficientes lugares disponibles");

    expect(store.sales).toHaveLength(0);
    expect(store.departure?.occupiedSeats).toBe(2);
  });

  it("respeta el máximo configurado por venta", async () => {
    store.maxTickets = 1;

    await expect(
      sell({ tickets: [{ fareId: GENERAL_FARE_ID }, { fareId: STUDENT_FARE_ID }] }, ACTOR),
    ).rejects.toThrow("Puedes vender como máximo 1 boletos");
    expect(store.sales).toHaveLength(0);
  });

  it("no vende vehículos si el lote excede el espacio compartido", async () => {
    const SUV_FARE_ID = "44444444-4444-4444-8444-444444444444";
    store.departure!.vesselKind = "FERRY";
    store.fares = [
      fare({
        id: VEHICLE_FARE_ID,
        vesselKind: "FERRY",
        category: "VEHICLE",
        vehicleTypeId: 1,
        vehicleSpace: "CAR",
      }),
      fare({
        id: SUV_FARE_ID,
        vesselKind: "FERRY",
        category: "VEHICLE",
        vehicleTypeId: 3,
        vehicleSpace: "CAR",
      }),
    ];
    store.vehicleSpaces.set("CAR", { capacity: 1, occupied: 0 });

    await expect(
      sell(
        {
          tickets: [{ fareId: VEHICLE_FARE_ID }, { fareId: SUV_FARE_ID }],
        },
        ACTOR,
      ),
    ).rejects.toThrow("Ya no hay espacio para autos y camionetas");
    expect(store.sales).toHaveLength(0);
    expect(store.departure?.occupiedSeats).toBe(0);
  });

  it("rechaza una tarifa seleccionada que no corresponde a la embarcación", async () => {
    store.fares.push(
      fare({
        id: VEHICLE_FARE_ID,
        vesselKind: "FERRY",
        category: "VEHICLE",
        vehicleTypeId: 1,
      }),
    );
    await expect(sell({ tickets: [{ fareId: VEHICLE_FARE_ID }] }, ACTOR)).rejects.toThrow(
      "ya no está vigente",
    );
    expect(store.sales).toHaveLength(0);
  });

  it("asigna los lugares libres más bajos cuando hay huecos por cancelación", async () => {
    store.departure!.passengerCapacity = 40;
    store.departure!.occupiedSeats = 39;
    store.departure!.activeSeats = Array.from({ length: 40 }, (_, i) => i + 1).filter(
      (seat) => seat !== 4,
    );

    const single = await sell({ tickets: [{ fareId: GENERAL_FARE_ID }] }, ACTOR);
    expect(single.tickets.map((t) => t.seatNumber)).toEqual([4]);
    expect(single.departureClosed).toBe(true);
  });

  it("asigna lugares no consecutivos si hay varios huecos libres", async () => {
    store.departure!.passengerCapacity = 10;
    store.departure!.occupiedSeats = 4;
    store.departure!.activeSeats = [1, 3, 4, 6];

    const multi = await sell(
      {
        tickets: [
          { fareId: GENERAL_FARE_ID },
          { fareId: GENERAL_FARE_ID },
          { fareId: GENERAL_FARE_ID },
        ],
      },
      ACTOR,
    );
    expect(multi.tickets.map((t) => t.seatNumber)).toEqual([2, 5, 7]);
  });

  it("rechaza con TICKET_SALE_TOTAL_CHANGED sin cobrar si la tarifa cambió desde la vista previa", async () => {
    const error = await sell(
      {
        tickets: [{ fareId: GENERAL_FARE_ID }, { fareId: STUDENT_FARE_ID }],
        expectedTotalCents: 1200,
      },
      ACTOR,
    ).catch((err: unknown) => err);

    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe("TICKET_SALE_TOTAL_CHANGED");
    expect((error as DomainError).message).toBe("La tarifa cambió. Revisa la compra otra vez.");
    expect(store.sales).toHaveLength(0);
    expect(store.cashShiftChecks).toBe(0);
    expect(store.departure?.occupiedSeats).toBe(0);
  });

  it("cobra normalmente cuando expectedTotalCents coincide con el total calculado en servidor", async () => {
    const result = await sell(
      {
        tickets: [{ fareId: GENERAL_FARE_ID }, { fareId: STUDENT_FARE_ID }],
        expectedTotalCents: 1500,
      },
      ACTOR,
    );

    expect(result.totalCents).toBe(1500);
    expect(store.sales).toHaveLength(1);
    expect(store.departure?.occupiedSeats).toBe(2);
  });

  it("la vista previa calcula desglose, total y lugares disponibles sin registrar venta ni tocar la caja", async () => {
    store.departure!.passengerCapacity = 5;
    store.departure!.occupiedSeats = 1;

    const result = await preview(
      {
        tickets: [
          { fareId: GENERAL_FARE_ID },
          { fareId: GENERAL_FARE_ID },
          { fareId: STUDENT_FARE_ID },
        ],
      },
      ACTOR,
    );

    expect(result).toMatchObject({
      departureId: "departure-1",
      vesselKind: "BOAT",
      vesselName: "Lancha 1",
      destinationDockName: "Villa Allende",
      availableSeats: 4,
      ticketCount: 3,
      totalCents: 2500,
      lines: [
        {
          fareId: GENERAL_FARE_ID,
          category: "GENERAL",
          quantity: 2,
          unitAmountCents: 1000,
          subtotalCents: 2000,
        },
        {
          fareId: STUDENT_FARE_ID,
          category: "STUDENT",
          quantity: 1,
          unitAmountCents: 500,
          subtotalCents: 500,
        },
      ],
    });
    expect(store.sales).toHaveLength(0);
    expect(store.cashShiftChecks).toBe(0);
    expect(store.departure?.occupiedSeats).toBe(1);
  });

  it("la vista previa avisa con el mismo mensaje si ya no caben los boletos", async () => {
    store.departure!.passengerCapacity = 2;
    store.departure!.occupiedSeats = 1;

    await expect(
      preview({ tickets: [{ fareId: GENERAL_FARE_ID }, { fareId: STUDENT_FARE_ID }] }, ACTOR),
    ).rejects.toThrow("No hay suficientes lugares disponibles");
    expect(store.sales).toHaveLength(0);
    expect(store.cashShiftChecks).toBe(0);
  });
});
