"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { ScrollTable } from "@/components/ui/scroll-table";
import { formatLongDayMonth } from "@/domain/reports/day-detail";

const currency = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
const formatPesos = (cents: number) => currency.format(cents / 100);

export interface DayIncomeRow {
  dateKey: string;
  label: string;
  ticketsSold: number;
  grossRevenueCents: number;
  refundsCents: number;
  balanceRefundsCents: number;
  cashRefundsCents: number;
  netRevenueCents: number;
  topUpsCents: number;
}

export interface DayIncomeTableProps {
  rows: DayIncomeRow[];
  /** Construye el enlace al detalle del día para cada `dateKey`. */
  hrefPrefix: string;
  /** Parámetros de búsqueda opcionales (p. ej. `?muelle=…`). */
  hrefQuery?: string;
  emptyMessage?: string;
  topUpsColumnLabel?: string;
  tableLabel?: string;
}

/**
 * Tabla visible «Ingreso por día» (el día más reciente arriba).
 * Cada fila es clicable por completo, con foco visible y nombre accesible «Ver detalle del 10 de diciembre».
 */
export function DayIncomeTable({
  rows,
  hrefPrefix,
  hrefQuery = "",
  emptyMessage = "Sin movimientos registrados en este periodo.",
  topUpsColumnLabel = "Recargas del día",
  tableLabel = "Ingreso por día",
}: DayIncomeTableProps) {
  const router = useRouter();

  return (
    <ScrollTable label={tableLabel}>
      <table className="w-full min-w-[740px] border-collapse text-sm">
        <thead>
          <tr className="border-line text-ink-muted border-b text-left text-xs font-bold uppercase">
            <th scope="col" className="py-2.5 pr-3">
              Fecha
            </th>
            <th scope="col" className="py-2.5 pr-3 text-right">
              Boletos vendidos
            </th>
            <th scope="col" className="py-2.5 pr-3 text-right">
              Ingreso bruto
            </th>
            <th scope="col" className="py-2.5 pr-3 text-right">
              Devoluciones
            </th>
            <th scope="col" className="py-2.5 pr-3 text-right">
              Ingreso neto
            </th>
            <th scope="col" className="py-2.5 pr-3 text-right">
              {topUpsColumnLabel}
            </th>
            <th scope="col" className="w-10 py-2.5 text-right">
              <span className="sr-only">Detalle</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-line divide-y">
          {rows.length === 0 ? (
            <tr>
              <td colSpan={7} className="text-ink-muted py-6 text-center">
                {emptyMessage}
              </td>
            </tr>
          ) : (
            rows.map((row) => {
              const href = `${hrefPrefix}/${row.dateKey}${hrefQuery}`;
              const longDate = formatLongDayMonth(row.dateKey);
              const accessibleName = `Ver detalle del ${longDate}`;
              return (
                <tr
                  key={row.dateKey}
                  onClick={(e) => {
                    if ((e.target as HTMLElement).closest("a, button")) return;
                    router.push(href);
                  }}
                  className="hover:bg-surface/60 focus-within:bg-surface/60 cursor-pointer"
                >
                  <td className="py-2.5 pr-3">
                    <Link
                      href={href}
                      aria-label={accessibleName}
                      className="text-brand-accent hover:text-brand focus-visible:ring-brand-accent inline-flex min-h-11 items-center rounded-lg px-1 font-semibold underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:outline-none"
                    >
                      {row.label.charAt(0).toUpperCase() + row.label.slice(1)}
                    </Link>
                  </td>
                  <td className="text-ink py-2.5 pr-3 text-right tabular-nums">
                    {row.ticketsSold.toLocaleString("es-MX")}
                  </td>
                  <td className="text-ink py-2.5 pr-3 text-right tabular-nums">
                    {formatPesos(row.grossRevenueCents)}
                  </td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">
                    <span
                      className={
                        row.refundsCents > 0 ? "text-danger-ink font-semibold" : "text-ink-muted"
                      }
                    >
                      {row.refundsCents > 0 ? `−${formatPesos(row.refundsCents)}` : formatPesos(0)}
                    </span>
                    {row.refundsCents > 0 && (
                      <span className="text-ink-muted block text-[11px]">
                        Saldo {formatPesos(row.balanceRefundsCents)} · Efvo.{" "}
                        {formatPesos(row.cashRefundsCents)}
                      </span>
                    )}
                  </td>
                  <td className="text-ink py-2.5 pr-3 text-right font-bold tabular-nums">
                    {formatPesos(row.netRevenueCents)}
                  </td>
                  <td className="text-ink py-2.5 pr-3 text-right tabular-nums">
                    {formatPesos(row.topUpsCents)}
                  </td>
                  <td className="text-ink-muted py-2.5 text-right">
                    <ChevronRight className="inline size-4" aria-hidden="true" />
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </ScrollTable>
  );
}
