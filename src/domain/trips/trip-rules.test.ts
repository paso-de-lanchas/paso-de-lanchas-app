import { describe, expect, it } from "vitest";

import {
  canFinishTrip,
  canStartTrip,
  elapsedSeconds,
  formatDurationLabel,
  formatMexicoTime,
  formatTripTimer,
  isTripOverdue,
  isTripTooShort,
  mexicoCityDayBounds,
  minutesInTransit,
} from "./trip-rules";

const departed = new Date("2026-11-28T15:00:00.000Z");
const after = (minutes: number) => new Date(departed.getTime() + minutes * 60_000);
const afterSec = (seconds: number) => new Date(departed.getTime() + seconds * 1000);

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

  it("cuenta segundos y minutos completos en tránsito, sin negativos", () => {
    expect(elapsedSeconds(departed, afterSec(222.9))).toBe(222);
    expect(elapsedSeconds(departed, afterSec(-10))).toBe(0);
    expect(minutesInTransit(departed, after(10.9))).toBe(10);
    expect(minutesInTransit(departed, after(-5))).toBe(0);
  });

  it("formatea el cronómetro en mm:ss y las duraciones cortas", () => {
    expect(formatTripTimer(0)).toBe("00:00");
    expect(formatTripTimer(222)).toBe("03:42");
    expect(formatTripTimer(3661)).toBe("61:01");
    expect(formatTripTimer(-5)).toBe("00:00");

    expect(formatDurationLabel(45)).toBe("45 s");
    expect(formatDurationLabel(660)).toBe("11 min");
    expect(formatDurationLabel(260)).toBe("4 min 20 s");
  });

  it("avisa solo cuando se pasa del máximo, no al llegar a él", () => {
    expect(isTripOverdue(departed, after(60), 60)).toBe(false);
    expect(isTripOverdue(departed, after(61), 60)).toBe(true);
  });

  it("advierte si el viaje lleva mucho menos que la duración típica del cruce", () => {
    // Cruce típico de 10 min → umbral de 4 min (240 s)
    expect(isTripTooShort(departed, afterSec(90), 10)).toBe(true);
    expect(isTripTooShort(departed, afterSec(239), 10)).toBe(true);
    expect(isTripTooShort(departed, afterSec(240), 10)).toBe(false);
    expect(isTripTooShort(departed, afterSec(30), 0)).toBe(false);
  });

  it("calcula inicio y fin del día en hora de México (UTC-6)", () => {
    // 2026-12-04T03:00:00Z son las 21:00 del 3 de diciembre en México
    const { start, end } = mexicoCityDayBounds(new Date("2026-12-04T03:00:00.000Z"));
    expect(start.toISOString()).toBe("2026-12-03T06:00:00.000Z");
    expect(end.toISOString()).toBe("2026-12-04T06:00:00.000Z");

    expect(formatMexicoTime(new Date("2026-12-04T14:35:00.000Z"))).toBe("08:35");
  });
});
