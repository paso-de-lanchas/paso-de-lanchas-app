import { createGetCashDesk } from "@/application/cash/cash-desk";
import { csvCell } from "@/domain/shared/mask-contact";
import { Money } from "@/domain/shared/money";
import { PrismaCashShiftRepository } from "@/infrastructure/cash/prisma-cash-shift-repository";
import { requireApiRole } from "@/lib/auth/require-role";

export async function GET(): Promise<Response> {
  const auth = await requireApiRole("ADMIN");
  if (!auth.ok) return auth.response;

  const repo = new PrismaCashShiftRepository();
  const desk = await createGetCashDesk(repo)(auth.user.id);
  const shift = desk.lastClosed;

  if (!shift) {
    return Response.json(
      {
        error: "NO_CLOSED_CASH_SHIFT",
        message: "Cierra el turno de caja antes de exportar el corte.",
      },
      { status: 404 },
    );
  }

  const lines = [
    ["Concepto", "Cantidad", "Monto (MXN)"].map(csvCell).join(","),
    [
      "Recargas en efectivo",
      shift.cut.cashTopUps.count,
      shift.cut.cashTopUps.amount.toDecimalString(),
    ]
      .map(csvCell)
      .join(","),
    [
      "Boletos de taquilla en efectivo",
      shift.cut.ticketSales.count,
      shift.cut.ticketSales.amount.toDecimalString(),
    ]
      .map(csvCell)
      .join(","),
    [
      "Devoluciones en efectivo",
      shift.cut.cashRefunds.count,
      `-${shift.cut.cashRefunds.amount.toDecimalString()}`,
    ]
      .map(csvCell)
      .join(","),
    ["Total esperado en caja", "", shift.cut.total.toDecimalString()].map(csvCell).join(","),
  ];

  if (shift.countedCashCents !== null && shift.countedCashCents !== undefined) {
    lines.push(
      ["Efectivo contado declarado", "", Money.fromCents(shift.countedCashCents).toDecimalString()]
        .map(csvCell)
        .join(","),
    );
  }
  if (shift.differenceCents !== null && shift.differenceCents !== undefined) {
    const sign = shift.differenceCents < 0 ? "-" : "";
    lines.push(
      [
        "Diferencia",
        "",
        `${sign}${Money.fromCents(Math.abs(shift.differenceCents)).toDecimalString()}`,
      ]
        .map(csvCell)
        .join(","),
    );
  }
  if (shift.differenceNote) {
    lines.push(["Nota de diferencia", "", shift.differenceNote].map(csvCell).join(","));
  }

  const csvBody = `\uFEFF${lines.join("\r\n")}\r\n`;

  return new Response(csvBody, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="corte-caja-${shift.id.slice(0, 8)}.csv"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
