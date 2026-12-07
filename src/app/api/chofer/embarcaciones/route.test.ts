import { describe, expect, it, vi } from "vitest";

const { requireApiRoleMock, listVesselsMock, listTodayTripsMock, listDocksStatusMock } = vi.hoisted(
  () => ({
    requireApiRoleMock: vi.fn(),
    listVesselsMock: vi.fn(),
    listTodayTripsMock: vi.fn(),
    listDocksStatusMock: vi.fn(),
  }),
);

vi.mock("@/lib/auth/require-role", () => ({
  requireApiRole: requireApiRoleMock,
}));

vi.mock("@/infrastructure/db/prisma", () => ({
  prisma: {},
}));

vi.mock("@/infrastructure/trips/prisma-driver-vessels-reader", () => ({
  PrismaDriverVesselsReader: class {
    listVesselsOfDriver = listVesselsMock;
  },
}));

vi.mock("@/infrastructure/trips/prisma-driver-today-trips-reader", () => ({
  PrismaDriverTodayTripsReader: class {
    listFinishedTripsByDriverInRange = listTodayTripsMock;
  },
}));

vi.mock("@/infrastructure/trips/driver-docks-status", () => ({
  listDriverDocksStatus: listDocksStatusMock,
}));

import { GET } from "./route";

describe("GET /api/chofer/embarcaciones", () => {
  it("devuelve 401/403 si la sesión no es de chofer", async () => {
    requireApiRoleMock.mockResolvedValueOnce({
      ok: false,
      response: Response.json({ error: "FORBIDDEN" }, { status: 403 }),
    });

    const response = await GET();
    expect(response.status).toBe(403);
  });

  it("devuelve embarcaciones, muelles y viajes del día del chofer con Cache-Control: no-store", async () => {
    requireApiRoleMock.mockResolvedValueOnce({
      ok: true,
      user: { id: "driver-1", role: "DRIVER", fullName: "Ramón Chofer" },
    });
    listVesselsMock.mockResolvedValueOnce([
      {
        vesselId: "v-1",
        code: "L-01",
        name: "Lancha 01",
        kind: "BOAT",
        color: "Azul",
        passengerCapacity: 40,
        status: "ACTIVE",
        departure: {
          id: "dep-1",
          status: "BOARDING",
          queuePosition: null,
          originDockId: "dock-coa",
          originDockCode: "COA",
          originDockName: "Coatzacoalcos",
          destinationDockId: "dock-val",
          destinationDockCode: "VAL",
          destinationDockName: "Villa Allende",
          occupiedSeats: 15,
          passengerCapacity: 40,
          arrivalConfirmedAt: new Date("2026-12-06T14:00:00.000Z"),
          startRequestedAt: null,
          lastStartRejectionReason: null,
          departedAt: null,
          vehicleCapacities: [],
        },
      },
    ]);
    listTodayTripsMock.mockResolvedValueOnce([
      {
        id: "trip-1",
        vesselCode: "L-01",
        vesselName: "Lancha 01",
        vesselKind: "BOAT",
        originDockName: "Coatzacoalcos",
        destinationDockName: "Villa Allende",
        occupiedSeats: 30,
        passengerCapacity: 40,
        departedAt: new Date("2026-12-04T15:00:00.000Z"),
        arrivedAt: new Date("2026-12-04T15:10:00.000Z"),
      },
    ]);
    listDocksStatusMock.mockResolvedValueOnce([
      {
        id: "dock-coa",
        code: "COA",
        name: "Coatzacoalcos",
        open: true,
        opensAtLabel: "06:00",
        reason: null,
      },
      {
        id: "dock-val",
        code: "VAL",
        name: "Villa Allende",
        open: true,
        opensAtLabel: "06:00",
        reason: null,
      },
    ]);

    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");

    const body = await response.json();
    expect(body.vessels).toHaveLength(1);
    expect(body.vessels[0]).toMatchObject({
      vesselId: "v-1",
      availableSeats: 25,
      canRequestStart: true,
      hasPendingStartRequest: false,
      canStart: true,
      canFinish: false,
    });
    expect(body.todayTrips).toMatchObject({
      totalTrips: 1,
      totalPassengers: 30,
    });
    expect(body.docks).toHaveLength(2);
    expect(listVesselsMock).toHaveBeenCalledWith("driver-1");
  });
});
