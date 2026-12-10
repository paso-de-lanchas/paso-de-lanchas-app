import { canOperateKind } from "@/domain/auth/staff-area";

import type {
  AdminNotificationItem,
  AdminNotificationsReader,
  AdminNotificationsSnapshot,
  ListAdminNotificationsInput,
  PendingServiceRequestRecord,
} from "./ports";

function vesselKindLabel(kind: "BOAT" | "FERRY"): string {
  return kind === "FERRY" ? "Transbordador" : "Lancha";
}

function serviceRequestKindLabel(kind: PendingServiceRequestRecord["kind"]): string {
  switch (kind) {
    case "SUSPEND":
      return "suspensión";
    case "RESUME":
      return "reanudación";
    case "EXTRA_ON":
      return "servicio extraordinario";
    case "EXTRA_OFF":
      return "fin de servicio extraordinario";
  }
}

/**
 * Obtiene las solicitudes de operación pendientes por confirmar para el muelle y área
 * del administrador, ordenadas de la más antigua a la más reciente.
 */
export function createListAdminNotifications(reader: AdminNotificationsReader) {
  return async function listAdminNotifications(
    input: ListAdminNotificationsInput,
  ): Promise<AdminNotificationsSnapshot> {
    if (!input.dockId) {
      return { total: 0, items: [] };
    }

    const [arrivals, tripStarts, seatReleases, queueExits, serviceRequests] = await Promise.all([
      reader.listPendingArrivals(input.dockId),
      reader.listPendingTripStarts(input.dockId),
      reader.listPendingSeatReleases ? reader.listPendingSeatReleases(input.dockId) : [],
      reader.listPendingQueueExits ? reader.listPendingQueueExits(input.dockId) : [],
      reader.listPendingServiceRequests(input.dockId),
    ]);

    const itemsWithDate: Array<{ item: AdminNotificationItem; createdAtMs: number }> = [];

    for (const arr of arrivals) {
      if (!canOperateKind(input.area, arr.vesselKind)) continue;
      const driver = arr.driverName ?? "Chofer asignado";
      const kindText = vesselKindLabel(arr.vesselKind);
      itemsWithDate.push({
        createdAtMs: arr.createdAt.getTime(),
        item: {
          id: `arrival:${arr.departureId}`,
          kind: "ARRIVAL",
          title: `Llegada por confirmar · ${kindText} ${arr.vesselCode} «${arr.vesselName}»`,
          detail: arr.isReturn
            ? `Regreso desde ${arr.destinationDockName} · Chofer ${driver}`
            : `Chofer ${driver} declaró muelle`,
          createdAtIso: arr.createdAt.toISOString(),
          href: "/admin/operacion#por-confirmar-heading",
        },
      });
    }

    for (const start of tripStarts) {
      if (!canOperateKind(input.area, start.vesselKind)) continue;
      const driver = start.driverName ?? "Chofer asignado";
      const kindText = vesselKindLabel(start.vesselKind);
      itemsWithDate.push({
        createdAtMs: start.requestedAt.getTime(),
        item: {
          id: `start:${start.departureId}`,
          kind: "TRIP_START",
          title: `Solicitud de salida · ${kindText} ${start.vesselCode} «${start.vesselName}»`,
          detail: `Chofer ${driver} · ${start.occupiedSeats}/${start.passengerCapacity} lugares`,
          createdAtIso: start.requestedAt.toISOString(),
          href: "/admin/operacion#por-confirmar-heading",
        },
      });
    }

    for (const sr of seatReleases) {
      if (!canOperateKind(input.area, sr.vesselKind)) continue;
      const driver = sr.driverName ?? "Chofer asignado";
      const available = Math.max(0, sr.passengerCapacity - sr.occupiedSeats);
      const freeLabel = available === 1 ? "1 lugar libre" : `${available} lugares libres`;
      itemsWithDate.push({
        createdAtMs: sr.requestedAt.getTime(),
        item: {
          id: `seat-release:${sr.departureId}`,
          kind: "SEAT_RELEASE",
          title: `Asiento libre · Lancha ${sr.vesselCode} «${sr.vesselName}»`,
          detail: `${freeLabel} · ${driver} pide reabrir el abordaje`,
          createdAtIso: sr.requestedAt.toISOString(),
          href: "/admin/operacion#por-confirmar-heading",
        },
      });
    }

    for (const qe of queueExits) {
      if (!canOperateKind(input.area, qe.vesselKind)) continue;
      const driver = qe.driverName ?? "Chofer asignado";
      const kindText = vesselKindLabel(qe.vesselKind);
      const posLabel = qe.queuePosition !== null ? ` · Fila #${qe.queuePosition}` : "";
      const reservedLabel =
        qe.reservedSeatsCount > 0
          ? ` · ${qe.reservedSeatsCount} ${qe.reservedSeatsCount === 1 ? "apartado" : "apartados"}`
          : "";
      itemsWithDate.push({
        createdAtMs: qe.requestedAt.getTime(),
        item: {
          id: `queue-exit:${qe.departureId}`,
          kind: "QUEUE_EXIT",
          title: `Salir de la fila · ${kindText} ${qe.vesselCode} «${qe.vesselName}»`,
          detail: `Chofer ${driver}${posLabel}${reservedLabel}`,
          createdAtIso: qe.requestedAt.toISOString(),
          href: "/admin/operacion#por-confirmar-heading",
        },
      });
    }

    // Las solicitudes entre muelles aplican a todo el muelle sin restricción de área (ADR 0006).
    for (const req of serviceRequests) {
      itemsWithDate.push({
        createdAtMs: req.createdAt.getTime(),
        item: {
          id: `service:${req.requestId}`,
          kind: "SERVICE_REQUEST",
          title: `Solicitud de ${serviceRequestKindLabel(req.kind)} desde ${req.requestingDockName}`,
          detail: `${req.requestedByName}: ${req.reason}`,
          createdAtIso: req.createdAt.toISOString(),
          href: "/admin/operacion#solicitudes-servicio-heading",
        },
      });
    }

    itemsWithDate.sort((a, b) => a.createdAtMs - b.createdAtMs);
    const items = itemsWithDate.map((entry) => entry.item);

    return {
      total: items.length,
      items,
    };
  };
}
