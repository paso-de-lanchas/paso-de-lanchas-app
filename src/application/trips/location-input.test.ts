import { describe, expect, it } from "vitest";

import { recordLocationInputSchema } from "./location-input";

const ID = "3f2a1b4c-5d6e-4f70-8a9b-0c1d2e3f4a5b";
const point = { latitude: 18.15, longitude: -94.42, recordedAt: 1_700_000_000_000 };

const parse = (points: unknown[]) =>
  recordLocationInputSchema.safeParse({ departureId: ID, points });

describe("recordLocationInputSchema", () => {
  it("acepta un punto válido", () => {
    expect(parse([point]).success).toBe(true);
  });

  it("rechaza latitud o longitud fuera de rango", () => {
    expect(parse([{ ...point, latitude: 91 }]).success).toBe(false);
    expect(parse([{ ...point, longitude: -181 }]).success).toBe(false);
  });

  it("rechaza precisión negativa", () => {
    expect(parse([{ ...point, accuracyMeters: -1 }]).success).toBe(false);
  });

  it("rechaza lista vacía y más de 50 puntos", () => {
    expect(parse([]).success).toBe(false);
    expect(parse(Array.from({ length: 51 }, () => point)).success).toBe(false);
  });

  it("rechaza un departureId que no es UUID", () => {
    const result = recordLocationInputSchema.safeParse({ departureId: "x", points: [point] });
    expect(result.success).toBe(false);
  });
});
