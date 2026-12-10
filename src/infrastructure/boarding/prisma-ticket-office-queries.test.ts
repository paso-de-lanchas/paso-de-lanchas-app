import { describe, expect, it, vi } from "vitest";

import { PrismaClient } from "@/generated/prisma/client";

import { createPrismaTicketOfficeQueries } from "./prisma-ticket-office-queries";

describe("createPrismaTicketOfficeQueries", () => {
  it("limits cancellable boarding queries to active departures and 100 rows", async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const db = { boarding: { findMany } } as unknown as PrismaClient;

    await createPrismaTicketOfficeQueries(db).listCancellableBoardings("dock-id");

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          status: "BOARDED",
          departure: {
            originDockId: "dock-id",
            OR: [
              { vesselKind: "BOAT", status: { in: ["QUEUED", "BOARDING", "BOARDING_CLOSED"] } },
              { vesselKind: "FERRY", status: "BOARDING" },
            ],
          },
        },
        take: 100,
      }),
    );
  });
});
