import { describe, expect, it, vi } from "vitest";

import { DomainError } from "@/domain/shared/domain-error";

import type { SignOutEverywhereRepository } from "./ports";
import { createSignOutEverywhere } from "./sign-out-everywhere";

const NOW = new Date("2026-12-09T18:30:00.000Z");

describe("createSignOutEverywhere", () => {
  it("cierra sesiones, revoca QR y devuelve conteos para un pasajero autenticado", async () => {
    const signOutEverywhereMock = vi.fn(async () => ({
      sessionsClosed: 3,
      credentialsRevoked: 1,
    }));
    const repository: SignOutEverywhereRepository = {
      signOutEverywhere: signOutEverywhereMock,
    };

    const signOutEverywhere = createSignOutEverywhere({
      repository,
      clock: { now: () => NOW },
    });

    const result = await signOutEverywhere({ userId: "passenger-1", role: "PASSENGER" });

    expect(result).toEqual({ sessionsClosed: 3, credentialsRevoked: 1 });
    expect(signOutEverywhereMock).toHaveBeenCalledTimes(1);
    expect(signOutEverywhereMock).toHaveBeenCalledWith("passenger-1", NOW);
  });

  it.each(["ADMIN", "DRIVER", "SUPERADMIN"] as const)(
    "rechaza el rol %s con FORBIDDEN sin tocar el repositorio",
    async (role) => {
      const signOutEverywhereMock = vi.fn();
      const repository: SignOutEverywhereRepository = {
        signOutEverywhere: signOutEverywhereMock,
      };
      const signOutEverywhere = createSignOutEverywhere({
        repository,
        clock: { now: () => NOW },
      });

      await expect(signOutEverywhere({ userId: "staff-1", role })).rejects.toMatchObject({
        name: "DomainError",
        code: "FORBIDDEN",
      });
      expect(signOutEverywhereMock).not.toHaveBeenCalled();
    },
  );

  it("rechaza un userId vacío con FORBIDDEN", async () => {
    const signOutEverywhereMock = vi.fn();
    const repository: SignOutEverywhereRepository = {
      signOutEverywhere: signOutEverywhereMock,
    };
    const signOutEverywhere = createSignOutEverywhere({
      repository,
      clock: { now: () => NOW },
    });

    const error = await signOutEverywhere({ userId: "", role: "PASSENGER" }).catch((e) => e);
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe("FORBIDDEN");
    expect(signOutEverywhereMock).not.toHaveBeenCalled();
  });
});
