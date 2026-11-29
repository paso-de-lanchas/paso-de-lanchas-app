import { describe, expect, it } from "vitest";

import { canFinishTrip, canStartTrip, isTripOverdue, minutesInTransit } from "./trip-rules";

const departed = new Date("2026-11-28T15:00:00.000Z");
const after = (minutes: number) => new Date(departed.getTime() + minutes * 60_000);

describe("trip-rules", () => {
  it("solo se inicia desde BOARDING o BOARDING_CLOSED", () => {
    expect(canStartTrip("BOARDING")).toBe(true);
    expect(canStartTrip("BOARDING_CLOSED")).toBe(true);
    for (const s of ["QUEUED", "IN_TRANSIT", "FINISHED", "CANCELLED"] as const) {
      expect(canStartTrip(s)).toBe(false);
    }
  });

  it("solo se termina desde IN_TRANSIT", () => {
    expect(canFinishTrip("IN_TRANSIT")).toBe(true);
    expect(canFinishTrip("BOARDING_CLOSED")).toBe(false);
  });

  it("cuenta los minutos completos en tránsito, sin negativos", () => {
    expect(minutesInTransit(departed, after(10.9))).toBe(10);
    expect(minutesInTransit(departed, after(-5))).toBe(0);
  });

  it("avisa solo cuando se pasa del máximo, no al llegar a él", () => {
    expect(isTripOverdue(departed, after(60), 60)).toBe(false);
    expect(isTripOverdue(departed, after(61), 60)).toBe(true);
  });
});
