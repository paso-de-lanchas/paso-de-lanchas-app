import { describe, expect, it, vi } from "vitest";

import { DomainError } from "@/domain/shared/domain-error";

import type { DriverVesselUsageRepository } from "./ports";
import { createReleaseVessel } from "./release-vessel";
import { createUseVessel } from "./use-vessel";

const DRIVER_ID = "11111111-1111-4111-8111-111111111111";
const VESSEL_ID = "22222222-2222-4222-8222-222222222222";
const FIXED_NOW = new Date("2026-12-07T15:00:00.000Z");

describe("takeVessel & releaseVessel", () => {
  it("valida UUID y delega en useVesselInTx con la hora del reloj", async () => {
    const repo: DriverVesselUsageRepository = {
      useVesselInTx: vi.fn().mockResolvedValue({
        vesselId: VESSEL_ID,
        previousVesselId: null,
        cancelledDepartureId: null,
      }),
      releaseVesselInTx: vi.fn(),
    };

    const takeVessel = createUseVessel(repo, { now: () => FIXED_NOW });
    const result = await takeVessel({ driverId: DRIVER_ID, vesselId: VESSEL_ID });

    expect(result.vesselId).toBe(VESSEL_ID);
    expect(repo.useVesselInTx).toHaveBeenCalledWith({
      driverId: DRIVER_ID,
      vesselId: VESSEL_ID,
      at: FIXED_NOW,
    });
  });

  it("rechaza identificadores inválidos antes de tocar el repositorio", async () => {
    const repo: DriverVesselUsageRepository = {
      useVesselInTx: vi.fn(),
      releaseVesselInTx: vi.fn(),
    };
    const takeVessel = createUseVessel(repo, { now: () => FIXED_NOW });
    const releaseVessel = createReleaseVessel(repo, { now: () => FIXED_NOW });

    await expect(takeVessel({ driverId: "no-uuid", vesselId: VESSEL_ID })).rejects.toThrow(
      expect.objectContaining({ code: "INVALID_TRIP_INPUT" }),
    );
    await expect(releaseVessel({ driverId: "no-uuid" })).rejects.toThrow(
      expect.objectContaining({ code: "INVALID_TRIP_INPUT" }),
    );
    expect(repo.useVesselInTx).not.toHaveBeenCalled();
    expect(repo.releaseVesselInTx).not.toHaveBeenCalled();
  });

  it("propaga errores de dominio del repositorio (VESSEL_IN_USE / CURRENT_VESSEL_BUSY)", async () => {
    const repo: DriverVesselUsageRepository = {
      useVesselInTx: vi
        .fn()
        .mockRejectedValue(
          new DomainError("VESSEL_IN_USE", "Ramón ya está usando esta embarcación."),
        ),
      releaseVesselInTx: vi
        .fn()
        .mockRejectedValue(
          new DomainError(
            "CURRENT_VESSEL_BUSY",
            "Termina el viaje o el abordaje antes de dejar de usar esta embarcación.",
          ),
        ),
    };
    const takeVessel = createUseVessel(repo, { now: () => FIXED_NOW });
    const releaseVessel = createReleaseVessel(repo, { now: () => FIXED_NOW });

    await expect(takeVessel({ driverId: DRIVER_ID, vesselId: VESSEL_ID })).rejects.toThrow(
      expect.objectContaining({ code: "VESSEL_IN_USE" }),
    );
    await expect(releaseVessel({ driverId: DRIVER_ID })).rejects.toThrow(
      expect.objectContaining({ code: "CURRENT_VESSEL_BUSY" }),
    );
  });

  it("libera la embarcación actual mediante releaseVesselInTx", async () => {
    const repo: DriverVesselUsageRepository = {
      useVesselInTx: vi.fn(),
      releaseVesselInTx: vi.fn().mockResolvedValue({
        vesselId: null,
        previousVesselId: VESSEL_ID,
        cancelledDepartureId: "33333333-3333-4333-8333-333333333333",
      }),
    };
    const releaseVessel = createReleaseVessel(repo, { now: () => FIXED_NOW });
    const result = await releaseVessel({ driverId: DRIVER_ID });

    expect(result.previousVesselId).toBe(VESSEL_ID);
    expect(result.cancelledDepartureId).toBe("33333333-3333-4333-8333-333333333333");
    expect(repo.releaseVesselInTx).toHaveBeenCalledWith({
      driverId: DRIVER_ID,
      at: FIXED_NOW,
    });
  });

  it("bloquea con QUEUE_EXIT_REQUIRED al soltar o cambiar si la embarcación actual está en fila confirmada", async () => {
    const OTHER_VESSEL_ID = "44444444-4444-4444-8444-444444444444";
    const repo: DriverVesselUsageRepository = {
      findCurrentActiveDeparture: vi.fn().mockResolvedValue({
        id: "dep-1",
        vesselId: VESSEL_ID,
        status: "QUEUED",
        arrivalConfirmedAt: FIXED_NOW,
        originDockName: "Coatzacoalcos",
      }),
      useVesselInTx: vi.fn(),
      releaseVesselInTx: vi.fn(),
    };
    const takeVessel = createUseVessel(repo, { now: () => FIXED_NOW });
    const releaseVessel = createReleaseVessel(repo, { now: () => FIXED_NOW });

    await expect(
      takeVessel({ driverId: DRIVER_ID, vesselId: OTHER_VESSEL_ID }),
    ).rejects.toMatchObject({
      code: "QUEUE_EXIT_REQUIRED",
      message: "Ya estás en la fila de Coatzacoalcos. Solicita al administrador salir de la fila.",
    });
    await expect(releaseVessel({ driverId: DRIVER_ID })).rejects.toMatchObject({
      code: "QUEUE_EXIT_REQUIRED",
      message: "Ya estás en la fila de Coatzacoalcos. Solicita al administrador salir de la fila.",
    });
    expect(repo.useVesselInTx).not.toHaveBeenCalled();
    expect(repo.releaseVesselInTx).not.toHaveBeenCalled();
  });

  it("permite soltar o cambiar si la salida en fila aún no tiene llegada confirmada", async () => {
    const repo: DriverVesselUsageRepository = {
      findCurrentActiveDeparture: vi.fn().mockResolvedValue({
        id: "dep-1",
        vesselId: VESSEL_ID,
        status: "QUEUED",
        arrivalConfirmedAt: null,
        originDockName: "Coatzacoalcos",
      }),
      useVesselInTx: vi.fn(),
      releaseVesselInTx: vi.fn().mockResolvedValue({
        vesselId: null,
        previousVesselId: VESSEL_ID,
        cancelledDepartureId: "dep-1",
      }),
    };
    const releaseVessel = createReleaseVessel(repo, { now: () => FIXED_NOW });

    const res = await releaseVessel({ driverId: DRIVER_ID });
    expect(res.cancelledDepartureId).toBe("dep-1");
  });
});
