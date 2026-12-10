"use client";

import { ChevronDown, ChevronRight } from "lucide-react";
import { Fragment, useState } from "react";

import type { DaySaleView } from "@/application/reports/day-detail";
import { ScrollTable } from "@/components/ui/scroll-table";
import {
  boardingStatusLabel,
  fareCategoryLabel,
  paymentMethodLabel,
  refundMethodLabel,
  vesselKindLabel,
} from "@/domain/reports/day-detail";

const currency = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
const formatPesos = (cents: number) => currency.format(cents / 100);

const timeFormat = new Intl.DateTimeFormat("es-MX", {
  timeZone: "America/Mexico_City",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const dateTimeFormat = new Intl.DateTimeFormat("es-MX", {
  timeZone: "America/Mexico_City",
  dateStyle: "short",
  timeStyle: "short",
});

const shortDateFormat = new Intl.DateTimeFormat("es-MX", {
  timeZone: "America/Mexico_City",
  day: "numeric",
  month: "short",
});

export interface SerializedDayBoarding {
  id: string;
  ticketCode: string | null;
  seatNumber: number;
  fareCategory: string;
  status: DaySaleView["boardings"][number]["status"];
  amountChargedCents: number;
  refundedAmountCents: number;
  refundMethod: DaySaleView["boardings"][number]["refundMethod"];
  refundCashShiftId: string | null;
  cancelledAtIso: string | null;
  cancelledByName: string | null;
  cancelReason: string | null;
  vehicleLabel: string | null;
  vehiclePlate: string | null;
  vehicleTypeName: string | null;
}

export interface SerializedDaySale {
  id: string;
  createdAtIso: string;
  paymentMethod: DaySaleView["paymentMethod"];
  passengerDisplay: string;
  registeredByName: string;
  dockName: string;
  vesselName: string;
  vesselKind: DaySaleView["vesselKind"];
  destinationDockName: string;
  categoriesSummary: string;
  seatNumbersLabel: string;
  ticketCodesLabel: string;
  chargedCents: number;
  refundedCents: number;
  netCents: number;
  hasAnyCancellation: boolean;
  hasRefund: boolean;
  refundedOnAnotherDay: boolean;
  refundMethodSummary: string;
  cancellationSummary: Array<{
    cancelledByName: string | null;
    cancelledAtIso: string;
  }>;
  boardings: SerializedDayBoarding[];
}

export function DaySalesTable({
  sales,
  showDockColumn,
}: {
  sales: SerializedDaySale[];
  showDockColumn: boolean;
}) {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  function toggleRow(saleId: string) {
    setExpandedIds((prev) => ({ ...prev, [saleId]: !prev[saleId] }));
  }

  const colCount = showDockColumn ? 13 : 12;

  return (
    <ScrollTable label="Compras de boletos del día">
      <table className="w-full min-w-[1040px] border-collapse text-left text-sm">
        <thead>
          <tr className="border-line text-ink-muted border-b-2 text-xs font-bold uppercase">
            <th scope="col" className="w-12 px-2 py-2.5">
              <span className="sr-only">Detalle</span>
            </th>
            <th scope="col" className="px-2 py-2.5">
              Hora
            </th>
            <th scope="col" className="px-2 py-2.5">
              Código(s)
            </th>
            <th scope="col" className="px-2 py-2.5">
              Pasajero
            </th>
            {showDockColumn && (
              <th scope="col" className="px-2 py-2.5">
                Muelle
              </th>
            )}
            <th scope="col" className="px-2 py-2.5">
              Embarcación
            </th>
            <th scope="col" className="px-2 py-2.5">
              Lugar(es)
            </th>
            <th scope="col" className="px-2 py-2.5">
              Boletos
            </th>
            <th scope="col" className="px-2 py-2.5">
              Pago
            </th>
            <th scope="col" className="px-2 py-2.5 text-right">
              Cobrado
            </th>
            <th scope="col" className="px-2 py-2.5 text-right">
              Devuelto
            </th>
            <th scope="col" className="px-2 py-2.5 text-right">
              Neto
            </th>
            <th scope="col" className="px-2 py-2.5">
              Cobró / canceló
            </th>
          </tr>
        </thead>
        <tbody className="divide-line divide-y">
          {sales.length === 0 ? (
            <tr>
              <td colSpan={colCount} className="text-ink-muted px-3 py-8 text-center text-sm">
                No hay compras de boletos registradas con estos filtros.
              </td>
            </tr>
          ) : (
            sales.map((sale) => {
              const isOpen = Boolean(expandedIds[sale.id]);
              const panelId = `sale-detail-${sale.id}`;
              const createdAt = new Date(sale.createdAtIso);

              return (
                <Fragment key={sale.id}>
                  <tr className="hover:bg-surface/40 align-top">
                    <td className="px-1 py-1.5">
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        aria-controls={panelId}
                        aria-label={`${isOpen ? "Ocultar" : "Ver"} boletos de la compra de las ${timeFormat.format(createdAt)}`}
                        onClick={() => toggleRow(sale.id)}
                        className="text-brand hover:bg-surface focus-visible:ring-brand-accent inline-flex size-11 cursor-pointer items-center justify-center rounded-xl focus-visible:ring-2 focus-visible:outline-none"
                      >
                        {isOpen ? (
                          <ChevronDown className="size-4" aria-hidden="true" />
                        ) : (
                          <ChevronRight className="size-4" aria-hidden="true" />
                        )}
                      </button>
                    </td>
                    <td className="text-ink px-2 py-3 whitespace-nowrap tabular-nums">
                      {timeFormat.format(createdAt)}
                    </td>
                    <td className="text-ink-muted px-2 py-3 font-mono text-xs">
                      {sale.ticketCodesLabel}
                    </td>
                    <td className="text-ink px-2 py-3 font-semibold">{sale.passengerDisplay}</td>
                    {showDockColumn && (
                      <td className="text-ink px-2 py-3 whitespace-nowrap">{sale.dockName}</td>
                    )}
                    <td className="px-2 py-3">
                      <span className="text-ink block font-semibold">{sale.vesselName}</span>
                      <span className="text-ink-muted block text-xs">
                        {vesselKindLabel(sale.vesselKind)}
                      </span>
                    </td>
                    <td className="text-ink px-2 py-3 font-mono text-xs tabular-nums">
                      {sale.seatNumbersLabel}
                    </td>
                    <td className="text-ink px-2 py-3 text-xs font-medium">
                      {sale.categoriesSummary}
                    </td>
                    <td className="px-2 py-3 whitespace-nowrap">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${
                          sale.paymentMethod === "CASH"
                            ? "bg-warning-bg text-warning-ink"
                            : "bg-sky-100 text-sky-900"
                        }`}
                      >
                        {paymentMethodLabel(sale.paymentMethod)}
                      </span>
                    </td>
                    <td className="text-ink px-2 py-3 text-right font-semibold whitespace-nowrap tabular-nums">
                      {formatPesos(sale.chargedCents)}
                    </td>
                    <td className="px-2 py-3 text-right whitespace-nowrap">
                      {sale.hasAnyCancellation ? (
                        <div className="flex flex-col items-end">
                          <span
                            className={`font-semibold tabular-nums ${
                              sale.refundedCents > 0 ? "text-danger-ink" : "text-ink-muted"
                            }`}
                          >
                            {sale.refundedCents > 0
                              ? `−${formatPesos(sale.refundedCents)}`
                              : formatPesos(0)}
                          </span>
                          <span className="text-ink-muted text-xs">{sale.refundMethodSummary}</span>
                          {sale.refundedOnAnotherDay && sale.cancellationSummary[0] && (
                            <span className="text-warning-ink text-[11px] font-semibold">
                              Devuelto el{" "}
                              {shortDateFormat.format(
                                new Date(sale.cancellationSummary[0].cancelledAtIso),
                              )}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-ink-muted tabular-nums">—</span>
                      )}
                    </td>
                    <td className="text-ink px-2 py-3 text-right font-bold whitespace-nowrap tabular-nums">
                      {formatPesos(sale.netCents)}
                    </td>
                    <td className="px-2 py-3 text-xs">
                      <span className="text-ink block font-medium">{sale.registeredByName}</span>
                      {sale.cancellationSummary.length > 0 && (
                        <span className="text-danger-ink mt-0.5 block">
                          Canceló: {sale.cancellationSummary[0].cancelledByName ?? "Sistema"} (
                          {dateTimeFormat.format(
                            new Date(sale.cancellationSummary[0].cancelledAtIso),
                          )}
                          )
                        </span>
                      )}
                    </td>
                  </tr>

                  {isOpen && (
                    <tr id={panelId} className="bg-surface/50">
                      <td colSpan={colCount} className="px-4 py-3">
                        <div className="border-line overflow-x-auto rounded-xl border bg-white p-3">
                          <p className="text-ink mb-2 text-xs font-bold uppercase">
                            Boletos de la compra ({sale.boardings.length})
                          </p>
                          <table className="w-full min-w-[780px] border-collapse text-left text-xs">
                            <thead>
                              <tr className="border-line text-ink-muted border-b font-bold uppercase">
                                <th scope="col" className="px-2 py-1.5">
                                  Código
                                </th>
                                <th scope="col" className="px-2 py-1.5">
                                  Lugar
                                </th>
                                <th scope="col" className="px-2 py-1.5">
                                  Categoría
                                </th>
                                <th scope="col" className="px-2 py-1.5">
                                  Vehículo
                                </th>
                                <th scope="col" className="px-2 py-1.5">
                                  Estado
                                </th>
                                <th scope="col" className="px-2 py-1.5 text-right">
                                  Cobrado
                                </th>
                                <th scope="col" className="px-2 py-1.5 text-right">
                                  Devuelto
                                </th>
                                <th scope="col" className="px-2 py-1.5">
                                  Método y fecha de devolución
                                </th>
                                <th scope="col" className="px-2 py-1.5">
                                  Motivo
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-line divide-y">
                              {sale.boardings.map((b) => {
                                const code =
                                  b.ticketCode ?? `BOL-${b.id.slice(0, 6).toUpperCase()}`;
                                const vehicleText = b.vehicleLabel
                                  ? `${b.vehicleTypeName ? `${b.vehicleTypeName} · ` : ""}${b.vehicleLabel}${b.vehiclePlate ? ` (${b.vehiclePlate})` : ""}`
                                  : "—";
                                return (
                                  <tr key={b.id}>
                                    <td className="text-ink-muted px-2 py-2 font-mono">{code}</td>
                                    <td className="text-ink px-2 py-2 font-bold tabular-nums">
                                      #{b.seatNumber}
                                    </td>
                                    <td className="text-ink px-2 py-2">
                                      {fareCategoryLabel(b.fareCategory)}
                                    </td>
                                    <td className="text-ink-muted px-2 py-2">{vehicleText}</td>
                                    <td className="px-2 py-2">
                                      <span
                                        className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold ${
                                          b.status === "BOARDED"
                                            ? "bg-success-bg text-success-ink"
                                            : b.status === "CANCELLED"
                                              ? "bg-danger-bg text-danger-ink"
                                              : "bg-warning-bg text-warning-ink"
                                        }`}
                                      >
                                        {boardingStatusLabel(b.status)}
                                      </span>
                                    </td>
                                    <td className="text-ink px-2 py-2 text-right tabular-nums">
                                      {b.status === "REASSIGNED"
                                        ? `${formatPesos(0)} (reasignado)`
                                        : formatPesos(b.amountChargedCents)}
                                    </td>
                                    <td className="text-danger-ink px-2 py-2 text-right tabular-nums">
                                      {b.status === "CANCELLED" && b.refundedAmountCents > 0
                                        ? `−${formatPesos(b.refundedAmountCents)}`
                                        : formatPesos(0)}
                                    </td>
                                    <td className="text-ink-muted px-2 py-2">
                                      {b.status === "CANCELLED" ? (
                                        <>
                                          <span className="text-ink font-semibold">
                                            {refundMethodLabel(b.refundMethod, b.refundCashShiftId)}
                                          </span>
                                          {b.cancelledAtIso && (
                                            <span className="block">
                                              {dateTimeFormat.format(new Date(b.cancelledAtIso))}
                                              {b.cancelledByName ? ` · ${b.cancelledByName}` : ""}
                                            </span>
                                          )}
                                        </>
                                      ) : (
                                        "—"
                                      )}
                                    </td>
                                    <td className="text-ink-muted px-2 py-2">
                                      {b.cancelReason ?? "—"}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })
          )}
        </tbody>
      </table>
    </ScrollTable>
  );
}
