import { describe, expect, it, vi } from "vitest";

import type { ScheduleRepository } from "./ports";
import { createSetServiceSuspension } from "./set-service-suspension";

const DOCK_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_DOCK_ID = "22222222-2222-4222-8222-222222222222";
const ADMIN_ID = "33333333-3333-4333-8333-333333333333";
const now = new Date("2026-12-03T18:00:00.000Z");

describe("createSetServiceSuspension", () => {
  it("suspende el servicio del muelle y registra en bitácora", async () => {
    const repo: ScheduleRepository = {
      listServiceHoursByDock: vi.fn(),
      listActiveOverridesByDock: vi.fn(),
      closeActiveOverrides: vi.fn().mockResolvedValue(0),
      createOverride: vi.fn().mockResolvedValue({
        id: "ov-1",
        dockId: DOCK_ID,
        type: "SUSPENSION",
        reason: "Frente frío y oleaje alto",
        startsAt: now,
        endsAt: null,
        createdById: ADMIN_ID,
      }),
      getMaxBoardingMinutes: vi.fn(),
    };
    const audit = { log: vi.fn().mockResolvedValue(undefined) };

    const result = await createSetServiceSuspension(
      repo,
      { now: () => now },
      audit,
    )({
      dockId: DOCK_ID,
      suspended: true,
      reason: "Frente frío y oleaje alto",
      actorUserId: ADMIN_ID,
      actorDockId: DOCK_ID,
      actorRole: "ADMIN",
    });

    expect(result.suspended).toBe(true);
    expect(repo.createOverride).toHaveBeenCalledWith(
      expect.objectContaining({ dockId: DOCK_ID, type: "SUSPENSION" }),
    );
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: "SERVICE_SUSPENDED" }),
    );
  });

  it("reanuda el servicio cerrando suspensiones activas", async () => {
    const repo: ScheduleRepository = {
      listServiceHoursByDock: vi.fn(),
      listActiveOverridesByDock: vi.fn(),
      closeActiveOverrides: vi.fn().mockResolvedValue(1),
      createOverride: vi.fn(),
      getMaxBoardingMinutes: vi.fn(),
    };
    const audit = { log: vi.fn().mockResolvedValue(undefined) };

    const result = await createSetServiceSuspension(
      repo,
      { now: () => now },
      audit,
    )({
      dockId: DOCK_ID,
      suspended: false,
      reason: "Mejoraron las condiciones del clima",
      actorUserId: ADMIN_ID,
      actorDockId: DOCK_ID,
      actorRole: "ADMIN",
    });

    expect(result.suspended).toBe(false);
    expect(result.closedCount).toBe(1);
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: "SERVICE_RESUMED" }));
  });

  it("impide al administrador suspender otro muelle y permite al superadministrador operar sobre cualquier muelle existente", async () => {
    const repo: ScheduleRepository = {
      dockExists: vi.fn().mockImplementation(async (id: string) => id === OTHER_DOCK_ID),
      listServiceHoursByDock: vi.fn(),
      listActiveOverridesByDock: vi.fn(),
      closeActiveOverrides: vi.fn().mockResolvedValue(0),
      createOverride: vi.fn().mockResolvedValue({
        id: "ov-super",
        dockId: OTHER_DOCK_ID,
        type: "SUSPENSION",
        reason: "Cierre preventivo por Capitanía",
        startsAt: now,
        endsAt: null,
        createdById: ADMIN_ID,
      }),
      getMaxBoardingMinutes: vi.fn(),
    };
    const audit = { log: vi.fn().mockResolvedValue(undefined) };
    const setSuspension = createSetServiceSuspension(repo, { now: () => now }, audit);

    await expect(
      setSuspension({
        dockId: OTHER_DOCK_ID,
        suspended: true,
        reason: "Intento en otro muelle",
        actorUserId: ADMIN_ID,
        actorDockId: DOCK_ID,
        actorRole: "ADMIN",
      }),
    ).rejects.toMatchObject({ code: "DOCK_ACCESS_DENIED" });

    const res = await setSuspension({
      dockId: OTHER_DOCK_ID,
      suspended: true,
      reason: "Cierre preventivo por Capitanía",
      actorUserId: ADMIN_ID,
      actorDockId: null,
      actorRole: "SUPERADMIN",
    });
    expect(res.suspended).toBe(true);
    expect(res.override?.dockId).toBe(OTHER_DOCK_ID);

    await expect(
      setSuspension({
        dockId: "99999999-9999-4999-8999-999999999999",
        suspended: true,
        reason: "Muelle inexistente",
        actorUserId: ADMIN_ID,
        actorDockId: null,
        actorRole: "SUPERADMIN",
      }),
    ).rejects.toMatchObject({ code: "INVALID_DOCK" });
  });
});
