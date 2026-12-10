import { z } from "zod";

import { createListDepartureBoardings } from "@/application/departures/list-departure-boardings";
import { canOperateKind } from "@/domain/auth/staff-area";
import { csvCell } from "@/domain/shared/mask-contact";
import { prisma } from "@/infrastructure/db/prisma";
import { PrismaDepartureRepository } from "@/infrastructure/departures/prisma-departure-repository";
import { getCurrentStaffPost } from "@/lib/auth/auth";
import { requireApiRole } from "@/lib/auth/require-role";

const idSchema = z.string().uuid();

const timeFormat = new Intl.DateTimeFormat("es-MX", {
  timeZone: "America/Mexico_City",
  hour: "2-digit",
  minute: "2-digit",
});

const CATEGORY_LABEL: Record<string, string> = {
  GENERAL: "General",
  STUDENT: "Estudiante",
  INAPAM: "INAPAM",
  PEDESTRIAN: "Peatón",
  VEHICLE: "Vehículo",
};

const STATUS_LABEL: Record<string, string> = {
  BOARDED: "Abordado",
  CANCELLED: "Cancelado",
  REASSIGNED: "Reasignado",
};

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const auth = await requireApiRole("ADMIN");
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) {
    return Response.json({ error: "INVALID_ID", message: "Salida no válida." }, { status: 400 });
  }

  const post = await getCurrentStaffPost(auth.user.id);
  const actorDockId = post.dockId;

  const repo = new PrismaDepartureRepository(prisma);
  const departure = await repo.findDepartureById(parsed.data);
  if (
    !departure ||
    (actorDockId && actorDockId !== departure.originDockId) ||
    !canOperateKind(post.area, departure.vesselKind)
  ) {
    return Response.json(
      { error: "NOT_FOUND", message: "No se encontró la salida solicitada." },
      { status: 404 },
    );
  }

  const boardings = await createListDepartureBoardings(repo)({
    departureId: departure.id,
    actorDockId,
  });

  const headers = [
    "Lugar",
    "Pasajero",
    "Teléfono",
    "Tarifa",
    "Monto (MXN)",
    "Forma de pago",
    "Vehículo",
    "Hora",
    "Folio",
    "Estado",
  ];

  const lines = [
    headers.map(csvCell).join(","),
    ...boardings.map((item) => {
      const folio = item.ticketCode ?? `ABD-${item.id.slice(0, 6).toUpperCase()}`;
      const vehicle = item.vehicleLabel
        ? `${item.vehicleTypeName ?? "Vehículo"} ${item.vehicleLabel} (${item.vehiclePlate ?? "Sin placas"})`
        : "";
      const time = item.createdAt ? timeFormat.format(new Date(item.createdAt)) : "";
      return [
        item.seatNumber,
        item.passengerName,
        item.passengerPhoneMasked ?? "",
        CATEGORY_LABEL[item.fareCategory] ?? item.fareCategory,
        item.amountCharged,
        item.paymentMethod === "CASH" || item.isTicketOffice ? "Efectivo (taquilla)" : "Saldo (QR)",
        vehicle,
        time,
        folio,
        STATUS_LABEL[item.status] ?? item.status,
      ]
        .map(csvCell)
        .join(",");
    }),
  ];

  // BOM UTF-8 para que Excel abra acentos correctamente.
  const csvBody = `\uFEFF${lines.join("\r\n")}\r\n`;

  return new Response(csvBody, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="pasajeros-salida-${departure.id.slice(0, 8)}.csv"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
