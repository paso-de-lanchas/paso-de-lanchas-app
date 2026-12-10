import { describe, expect, it, vi } from "vitest";

import { createListAdminNotifications } from "./list-admin-notifications";
import type {
  AdminNotificationsReader,
  PendingArrivalRecord,
  PendingQueueExitRecord,
  PendingSeatReleaseRecord,
  PendingServiceRequestRecord,
  PendingTripStartRecord,
} from "./ports";

function makeReader(data?: {
  arrivals?: PendingArrivalRecord[];
  starts?: PendingTripStartRecord[];
  seatReleases?: PendingSeatReleaseRecord[];
  queueExits?: PendingQueueExitRecord[];
  serviceRequests?: PendingServiceRequestRecord[];
}): AdminNotificationsReader {
  return {
    listPendingArrivals: vi.fn().mockResolvedValue(data?.arrivals ?? []),
    listPendingTripStarts: vi.fn().mockResolvedValue(data?.starts ?? []),
    listPendingSeatReleases: vi.fn().mockResolvedValue(data?.seatReleases ?? []),
    listPendingQueueExits: vi.fn().mockResolvedValue(data?.queueExits ?? []),
    listPendingServiceRequests: vi.fn().mockResolvedValue(data?.serviceRequests ?? []),
  };
}

describe("createListAdminNotifications", () => {
  it("devuelve lista vacía sin consultar si el administrador no tiene muelle asignado", async () => {
    const reader = makeReader();
    const list = createListAdminNotifications(reader);

    const res = await list({ dockId: null, area: null });

    expect(res).toEqual({ total: 0, items: [] });
    expect(reader.listPendingArrivals).not.toHaveBeenCalled();
    expect(reader.listPendingTripStarts).not.toHaveBeenCalled();
    expect(reader.listPendingServiceRequests).not.toHaveBeenCalled();
  });

  it("filtra llegadas y salidas por área del administrador, conserva solicitudes entre muelles y ordena de más antigua a más reciente", async () => {
    const reader = makeReader({
      arrivals: [
        {
          departureId: "dep-ferry-1",
          vesselCode: "T-01",
          vesselName: "Grijalva",
          vesselKind: "FERRY",
          driverName: "Carlos",
          destinationDockName: "Coatzacoalcos",
          isReturn: true,
          createdAt: new Date("2026-12-08T12:00:00Z"),
        },
        {
          departureId: "dep-boat-1",
          vesselCode: "L-02",
          vesselName: "Allende",
          vesselKind: "BOAT",
          driverName: "Juan",
          destinationDockName: "Villa Allende",
          isReturn: false,
          createdAt: new Date("2026-12-08T12:05:00Z"),
        },
      ],
      starts: [
        {
          departureId: "dep-boat-2",
          vesselCode: "L-01",
          vesselName: "Coatza",
          vesselKind: "BOAT",
          driverName: "Pedro",
          occupiedSeats: 18,
          passengerCapacity: 25,
          requestedAt: new Date("2026-12-08T12:02:00Z"),
        },
        {
          departureId: "dep-ferry-2",
          vesselCode: "T-02",
          vesselName: "Istmo",
          vesselKind: "FERRY",
          driverName: "Luis",
          occupiedSeats: 10,
          passengerCapacity: 40,
          requestedAt: new Date("2026-12-08T12:01:00Z"),
        },
      ],
      serviceRequests: [
        {
          requestId: "req-1",
          kind: "SUSPEND",
          reason: "Viento fuerte",
          requestingDockName: "Villa Allende",
          requestedByName: "Ana",
          createdAt: new Date("2026-12-08T12:03:00Z"),
        },
      ],
    });

    const list = createListAdminNotifications(reader);

    // Admin de área BOAT: solo ve Lanchas + solicitudes de servicio entre muelles.
    const boatOnly = await list({ dockId: "dock-coa", area: "BOAT" });
    expect(boatOnly.total).toBe(3);
    expect(boatOnly.items.map((i) => i.id)).toEqual([
      "start:dep-boat-2",
      "service:req-1",
      "arrival:dep-boat-1",
    ]);
    expect(boatOnly.items[0]?.kind).toBe("TRIP_START");
    expect(boatOnly.items[0]?.href).toBe("/admin/operacion#por-confirmar-heading");
    expect(boatOnly.items[1]?.kind).toBe("SERVICE_REQUEST");
    expect(boatOnly.items[1]?.title).toBe("Solicitud de suspensión desde Villa Allende");
    expect(boatOnly.items[1]?.href).toBe("/admin/operacion#solicitudes-servicio-heading");
    expect(boatOnly.items[2]?.kind).toBe("ARRIVAL");
    expect(boatOnly.items[2]?.title).toContain("L-02");

    // Admin General (area: null): ve los 5 elementos ordenados cronológicamente.
    const general = await list({ dockId: "dock-coa", area: null });
    expect(general.total).toBe(5);
    expect(general.items.map((i) => i.id)).toEqual([
      "arrival:dep-ferry-1",
      "start:dep-ferry-2",
      "start:dep-boat-2",
      "service:req-1",
      "arrival:dep-boat-1",
    ]);
  });

  it("incluye avisos de asiento libre solo para admins de Lanchas o General", async () => {
    const reader = makeReader({
      seatReleases: [
        {
          departureId: "dep-seat-1",
          vesselCode: "L-03",
          vesselName: "Allende",
          vesselKind: "BOAT",
          driverName: "Mario",
          occupiedSeats: 18,
          passengerCapacity: 20,
          requestedAt: new Date("2026-12-09T12:10:00Z"),
        },
      ],
    });
    const list = createListAdminNotifications(reader);

    const boatAdmin = await list({ dockId: "dock-coa", area: "BOAT" });
    expect(boatAdmin.total).toBe(1);
    expect(boatAdmin.items[0]).toMatchObject({
      id: "seat-release:dep-seat-1",
      kind: "SEAT_RELEASE",
      href: "/admin/operacion#por-confirmar-heading",
    });
    expect(boatAdmin.items[0]?.detail).toContain("2 lugares libres");

    const ferryAdmin = await list({ dockId: "dock-coa", area: "FERRY" });
    expect(ferryAdmin.total).toBe(0);
  });

  it("incluye solicitudes de salir de la fila filtradas por área", async () => {
    const reader = makeReader({
      queueExits: [
        {
          departureId: "dep-qe-boat",
          vesselCode: "L-05",
          vesselName: "Allende",
          vesselKind: "BOAT",
          driverName: "Mario",
          queuePosition: 2,
          reservedSeatsCount: 1,
          requestedAt: new Date("2026-12-10T12:15:00Z"),
        },
        {
          departureId: "dep-qe-ferry",
          vesselCode: "T-01",
          vesselName: "Grijalva",
          vesselKind: "FERRY",
          driverName: "Carlos",
          queuePosition: 1,
          reservedSeatsCount: 0,
          requestedAt: new Date("2026-12-10T12:16:00Z"),
        },
      ],
    });
    const list = createListAdminNotifications(reader);

    const boatAdmin = await list({ dockId: "dock-coa", area: "BOAT" });
    expect(boatAdmin.total).toBe(1);
    expect(boatAdmin.items[0]).toMatchObject({
      id: "queue-exit:dep-qe-boat",
      kind: "QUEUE_EXIT",
      href: "/admin/operacion#por-confirmar-heading",
    });
    expect(boatAdmin.items[0]?.detail).toContain("Fila #2");
    expect(boatAdmin.items[0]?.detail).toContain("1 apartado");

    const generalAdmin = await list({ dockId: "dock-coa", area: null });
    expect(generalAdmin.total).toBe(2);
  });
});
