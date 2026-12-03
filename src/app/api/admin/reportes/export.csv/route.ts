import { createGenerateReport } from "@/application/reports/generate-report";
import { InputError } from "@/application/shared/input-error";
import { DomainError } from "@/domain/shared/domain-error";
import { csvCell } from "@/domain/shared/mask-contact";
import { Money } from "@/domain/shared/money";
import { prisma } from "@/infrastructure/db/prisma";
import { PrismaReportRepository } from "@/infrastructure/reports/prisma-report-repository";
import { requireApiRole } from "@/lib/auth/require-role";

export async function GET(request: Request): Promise<Response> {
  const auth = await requireApiRole("ADMIN", "SUPERADMIN");
  if (!auth.ok) return auth.response;

  const url = new URL(request.url);
  const rawInput = {
    preset: url.searchParams.get("preset") ?? "7d",
    from: url.searchParams.get("from") ?? undefined,
    to: url.searchParams.get("to") ?? undefined,
    dockId: url.searchParams.get("dockId") ?? undefined,
  };

  const dbUser = await prisma.user.findUnique({
    where: { id: auth.user.id },
    select: { dockId: true },
  });

  try {
    const report = await createGenerateReport(new PrismaReportRepository(prisma))(rawInput, {
      role: auth.user.role === "SUPERADMIN" ? "SUPERADMIN" : "ADMIN",
      dockId: dbUser?.dockId ?? null,
    });

    const lines: string[] = [
      ["Reporte", `Paso de Lanchas · ${report.scope.dockName}`].map(csvCell).join(","),
      ["Periodo", `${report.range.fromDateKey} a ${report.range.toDateKey} (${report.range.label})`]
        .map(csvCell)
        .join(","),
      "",
      ["Indicador", "Valor"].map(csvCell).join(","),
      ["Pasajeros transportados", report.kpis.passengers].map(csvCell).join(","),
      ["Vehículos en transbordador", report.kpis.vehicles].map(csvCell).join(","),
      ["Ingresos totales (MXN)", Money.fromCents(report.kpis.revenueCents).toDecimalString()]
        .map(csvCell)
        .join(","),
      [
        "Ingresos con saldo / QR (MXN)",
        Money.fromCents(report.kpis.balanceRevenueCents).toDecimalString(),
      ]
        .map(csvCell)
        .join(","),
      [
        "Ingresos en efectivo taquilla (MXN)",
        Money.fromCents(report.kpis.cashTicketRevenueCents).toDecimalString(),
      ]
        .map(csvCell)
        .join(","),
      ["Recargas en efectivo (MXN)", Money.fromCents(report.kpis.cashTopUpCents).toDecimalString()]
        .map(csvCell)
        .join(","),
      ["Recargas en línea (MXN)", Money.fromCents(report.kpis.onlineTopUpCents).toDecimalString()]
        .map(csvCell)
        .join(","),
      [
        "Reembolsos / cancelaciones (MXN)",
        Money.fromCents(report.kpis.refundsCents).toDecimalString(),
      ]
        .map(csvCell)
        .join(","),
      ["Viajes realizados", report.kpis.tripsCompleted].map(csvCell).join(","),
      ["Salidas canceladas", report.kpis.tripsCancelled].map(csvCell).join(","),
      ["Ocupación promedio (%)", `${report.kpis.avgOccupancyPct}%`].map(csvCell).join(","),
      "",
      [
        "Día",
        "Pasajeros",
        "Con saldo (MXN)",
        "Efectivo taquilla (MXN)",
        "Recargas en línea (MXN)",
        "Total ingresos (MXN)",
        "Viajes",
        "Canceladas",
        "Ocupación (%)",
      ]
        .map(csvCell)
        .join(","),
      ...report.byDay.map((d) =>
        [
          d.dateKey,
          d.passengers,
          Money.fromCents(d.balanceCents).toDecimalString(),
          Money.fromCents(d.cashCents).toDecimalString(),
          Money.fromCents(d.onlineTopUpCents).toDecimalString(),
          Money.fromCents(d.totalRevenueCents).toDecimalString(),
          d.trips,
          d.cancelledTrips,
          `${d.avgOccupancyPct}%`,
        ]
          .map(csvCell)
          .join(","),
      ),
    ];

    if (report.byCategory.length > 0) {
      lines.push("", ["Categoría", "Pasajeros", "Ingresos (MXN)"].map(csvCell).join(","));
      for (const c of report.byCategory) {
        lines.push(
          [c.label, c.count, Money.fromCents(c.revenueCents).toDecimalString()]
            .map(csvCell)
            .join(","),
        );
      }
    }

    if (report.byVehicleType.length > 0) {
      lines.push("", ["Tipo de vehículo", "Cruces", "Ingresos (MXN)"].map(csvCell).join(","));
      for (const v of report.byVehicleType) {
        lines.push(
          [v.vehicleTypeName, v.count, Money.fromCents(v.revenueCents).toDecimalString()]
            .map(csvCell)
            .join(","),
        );
      }
    }

    const csvBody = `\uFEFF${lines.join("\r\n")}\r\n`;

    return new Response(csvBody, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="reporte-${report.range.fromDateKey}-a-${report.range.toDateKey}.csv"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (error instanceof InputError || error instanceof DomainError) {
      return Response.json({ error: error.code, message: error.message }, { status: 400 });
    }
    throw error;
  }
}
