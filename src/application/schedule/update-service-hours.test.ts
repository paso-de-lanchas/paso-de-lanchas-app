import { describe, expect, it, vi } from "vitest";

import { DomainError } from "@/domain/shared/domain-error";

import type { ScheduleRepository } from "./ports";
import { createUpdateServiceHours } from "./update-service-hours";

const DOCK_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_DOCK_ID = "22222222-2222-4222-8222-222222222222";
const ADMIN_ID = "33333333-3333-4333-8333-333333333333";

const validWeek = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
  weekday,
  opensAt: weekday === 0 ? "07:00" : "06:00",
  closesAt: weekday === 0 || weekday === 6 ? "20:00" : "21:00",
}));

function makeRepo(overrides: Partial<ScheduleRepository> = {}): ScheduleRepository {
  return {
    dockExists: vi
      .fn()
      .mockImplementation(async (id: string) => id === DOCK_ID || id === OTHER_DOCK_ID),
    listServiceHoursByDock: vi.fn(),
    upsertServiceHours: vi.fn().mockResolvedValue(undefined),
    listActiveOverridesByDock: vi.fn(),
    createOverride: vi.fn(),
    closeActiveOverrides: vi.fn(),
    getMaxBoardingMinutes: vi.fn(),
    ...overrides,
  };
}

describe("createUpdateServiceHours", () => {
  it("guarda el horario semanal del muelle del administrador", async () => {
    const repo = makeRepo();
    await createUpdateServiceHours(repo)({
      dockId: DOCK_ID,
      actorUserId: ADMIN_ID,
      actorDockId: DOCK_ID,
      actorRole: "ADMIN",
      hours: validWeek,
    });

    expect(repo.upsertServiceHours).toHaveBeenCalledWith({
      dockId: DOCK_ID,
      hours: validWeek,
      actorUserId: ADMIN_ID,
    });
  });

  it("impide modificar el horario de otro muelle", async () => {
    const repo = makeRepo();
    await expect(
      createUpdateServiceHours(repo)({
        dockId: OTHER_DOCK_ID,
        actorUserId: ADMIN_ID,
        actorDockId: DOCK_ID,
        actorRole: "ADMIN",
        hours: validWeek,
      }),
    ).rejects.toMatchObject({ code: "DOCK_ACCESS_DENIED" });
    expect(repo.upsertServiceHours).not.toHaveBeenCalled();
  });

  it("permite al superadministrador actualizar el horario de cualquier muelle existente y rechaza uno inexistente", async () => {
    const repo = makeRepo();
    await createUpdateServiceHours(repo)({
      dockId: OTHER_DOCK_ID,
      actorUserId: ADMIN_ID,
      actorDockId: null,
      actorRole: "SUPERADMIN",
      hours: validWeek,
    });

    expect(repo.upsertServiceHours).toHaveBeenCalledWith({
      dockId: OTHER_DOCK_ID,
      hours: validWeek,
      actorUserId: ADMIN_ID,
    });

    await expect(
      createUpdateServiceHours(repo)({
        dockId: "99999999-9999-4999-8999-999999999999",
        actorUserId: ADMIN_ID,
        actorDockId: null,
        actorRole: "SUPERADMIN",
        hours: validWeek,
      }),
    ).rejects.toMatchObject({ code: "INVALID_DOCK" });
  });

  it("rechaza cuando la hora de cierre es menor o igual a la de apertura", async () => {
    const repo = makeRepo();
    const invalidWeek = validWeek.map((d) =>
      d.weekday === 1 ? { ...d, opensAt: "21:00", closesAt: "06:00" } : d,
    );
    await expect(
      createUpdateServiceHours(repo)({
        dockId: DOCK_ID,
        actorUserId: ADMIN_ID,
        actorDockId: DOCK_ID,
        actorRole: "ADMIN",
        hours: invalidWeek,
      }),
    ).rejects.toThrow(DomainError);
    expect(repo.upsertServiceHours).not.toHaveBeenCalled();
  });
});
