import {
  buildDayDetailCsv,
  createGetDayDetail,
  DAY_DETAIL_CSV_MAX_SALES,
} from "@/application/reports/day-detail";
import { DomainError } from "@/domain/shared/domain-error";
import { prisma } from "@/infrastructure/db/prisma";
import { PrismaDayDetailRepository } from "@/infrastructure/reports/prisma-day-detail-repository";
import { requireApiRole } from "@/lib/auth/require-role";

export async function GET(
  request: Request,
  context: { params: Promise<{ fecha: string }> },
): Promise<Response> {
  const auth = await requireApiRole("SUPERADMIN");
  if (!auth.ok) return auth.response;

  const { fecha } = await context.params;
  const url = new URL(request.url);
  const rawSearch: Record<string, string | undefined> = {
    vista: url.searchParams.get("vista") ?? undefined,
    muelle: url.searchParams.get("muelle") ?? undefined,
    tipo: url.searchParams.get("tipo") ?? undefined,
    pago: url.searchParams.get("pago") ?? undefined,
    devolucion: url.searchParams.get("devolucion") ?? undefined,
    pagina: "1",
  };

  try {
    const getDayDetail = createGetDayDetail(new PrismaDayDetailRepository(prisma));
    const detail = await getDayDetail(
      fecha,
      rawSearch,
      { role: "SUPERADMIN", dockId: null, area: null },
      { pageSize: DAY_DETAIL_CSV_MAX_SALES },
    );

    const csvBody = buildDayDetailCsv(detail);
    const suffix = detail.tab === "recargas" ? "recargas" : "boletos";

    return new Response(csvBody, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="detalle-${detail.dateKey}-${suffix}.csv"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (error instanceof DomainError) {
      return Response.json({ error: error.code, message: error.message }, { status: 400 });
    }
    throw error;
  }
}
