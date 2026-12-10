import { describe, expect, it } from "vitest";

import type { FareOption } from "@/domain/fares/fare-strategy";
import { DomainError } from "@/domain/shared/domain-error";
import { Money } from "@/domain/shared/money";

import { buildTicketOfficeBreakdown, resolveTicketOfficeFare } from "./ticket-office";

const NOW = new Date("2026-11-27T18:00:00.000Z");
const fares: FareOption[] = [
  {
    id: "fare-general",
    vesselKind: "BOAT",
    category: "GENERAL",
    vehicleTypeId: null,
    amount: Money.fromPesos("10.00"),
    validFrom: new Date("2026-11-01T00:00:00.000Z"),
    validTo: null,
  },
  {
    id: "fare-student",
    vesselKind: "BOAT",
    category: "STUDENT",
    vehicleTypeId: null,
    amount: Money.fromPesos("5.00"),
    validFrom: new Date("2026-11-01T00:00:00.000Z"),
    validTo: null,
  },
  {
    id: "fare-inapam",
    vesselKind: "BOAT",
    category: "INAPAM",
    vehicleTypeId: null,
    amount: Money.fromPesos("5.00"),
    validFrom: new Date("2026-11-01T00:00:00.000Z"),
    validTo: null,
  },
  {
    id: "fare-car",
    vesselKind: "FERRY",
    category: "VEHICLE",
    vehicleTypeId: 1,
    vehicleSpace: "CAR",
    vehicleTypeName: "Automóvil",
    amount: Money.fromPesos("15.00"),
    validFrom: new Date("2026-11-01T00:00:00.000Z"),
    validTo: null,
  },
  {
    id: "fare-pedestrian",
    vesselKind: "FERRY",
    category: "PEDESTRIAN",
    vehicleTypeId: null,
    amount: Money.fromPesos("1.00"),
    validFrom: new Date("2026-11-01T00:00:00.000Z"),
    validTo: null,
  },
];

describe("resolver tarifa de boleto en taquilla", () => {
  it("resuelve la categoría elegida y la tarifa vigente", () => {
    expect(resolveTicketOfficeFare("fare-student", "BOAT", fares, NOW)).toMatchObject({
      fareId: "fare-student",
      amount: Money.fromPesos("5.00"),
    });
  });

  it("rechaza una tarifa que no corresponde a la embarcación", () => {
    expect(() => resolveTicketOfficeFare("fare-car", "BOAT", fares, NOW)).toThrow(DomainError);
  });

  it("resuelve boleto de peatón y de vehículo en transbordador", () => {
    expect(resolveTicketOfficeFare("fare-pedestrian", "FERRY", fares, NOW).fareId).toBe(
      "fare-pedestrian",
    );
    expect(resolveTicketOfficeFare("fare-car", "FERRY", fares, NOW).fareId).toBe("fare-car");
  });

  it("no permite usar una tarifa vencida", () => {
    expect(() =>
      resolveTicketOfficeFare(
        "fare-general",
        "BOAT",
        fares.map((fare) =>
          fare.id === "fare-general" ? { ...fare, validTo: new Date(NOW.getTime()) } : fare,
        ),
        NOW,
      ),
    ).toThrow("La tarifa seleccionada ya no está vigente.");
  });
});

describe("desglose de venta en taquilla", () => {
  it("agrupa categorías y descuentos en orden y calcula subtotales y total", () => {
    const breakdown = buildTicketOfficeBreakdown(
      [
        { fareId: "fare-general" },
        { fareId: "fare-general" },
        { fareId: "fare-student" },
        { fareId: "fare-inapam" },
      ],
      "BOAT",
      fares,
      NOW,
    );

    expect(breakdown.ticketCount).toBe(4);
    expect(breakdown.total.cents).toBe(3000);
    expect(breakdown.lines).toEqual([
      {
        fareId: "fare-general",
        category: "GENERAL",
        vehicleTypeId: null,
        vehicleTypeName: null,
        quantity: 2,
        unitAmountCents: 1000,
        subtotalCents: 2000,
      },
      {
        fareId: "fare-student",
        category: "STUDENT",
        vehicleTypeId: null,
        vehicleTypeName: null,
        quantity: 1,
        unitAmountCents: 500,
        subtotalCents: 500,
      },
      {
        fareId: "fare-inapam",
        category: "INAPAM",
        vehicleTypeId: null,
        vehicleTypeName: null,
        quantity: 1,
        unitAmountCents: 500,
        subtotalCents: 500,
      },
    ]);
  });

  it("incluye el nombre del vehículo en transbordador", () => {
    const breakdown = buildTicketOfficeBreakdown(
      [{ fareId: "fare-pedestrian" }, { fareId: "fare-car" }],
      "FERRY",
      fares,
      NOW,
    );

    expect(breakdown.total.cents).toBe(1600);
    expect(breakdown.lines).toEqual([
      {
        fareId: "fare-pedestrian",
        category: "PEDESTRIAN",
        vehicleTypeId: null,
        vehicleTypeName: null,
        quantity: 1,
        unitAmountCents: 100,
        subtotalCents: 100,
      },
      {
        fareId: "fare-car",
        category: "VEHICLE",
        vehicleTypeId: 1,
        vehicleTypeName: "Automóvil",
        quantity: 1,
        unitAmountCents: 1500,
        subtotalCents: 1500,
      },
    ]);
  });

  it("rechaza el desglose si alguna tarifa no está vigente", () => {
    expect(() =>
      buildTicketOfficeBreakdown(
        [{ fareId: "fare-general" }, { fareId: "fare-car" }],
        "BOAT",
        fares,
        NOW,
      ),
    ).toThrow(DomainError);
  });
});
