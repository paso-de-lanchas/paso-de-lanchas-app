"use client";

import { ChevronDown, Plus, ReceiptText, Ship, SlidersHorizontal, Undo2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import type { WalletTransactionFilter, WalletTransactionType } from "@/application/wallet/ports";

/** Movimiento plano serializable para pasar del servidor al cliente sin objetos Date/Money. */
export interface WalletTransactionRowView {
  id: string;
  type: WalletTransactionType;
  dayLabel: string;
  timeLabel: string;
  title: string;
  subtitle: string;
  detail: string;
  amountText: string;
  isPositive: boolean;
  balanceAfterText: string;
  shortFolio: string;
}

interface FilterOption {
  filter: WalletTransactionFilter;
  slug: string;
  label: string;
}

const BASE_FILTERS: readonly FilterOption[] = [
  { filter: "ALL", slug: "todos", label: "Todos" },
  { filter: "TRIPS", slug: "viajes", label: "Viajes" },
  { filter: "TOPUPS", slug: "recargas", label: "Recargas" },
  { filter: "REFUNDS", slug: "reembolsos", label: "Reembolsos" },
];

const ADJUSTMENT_FILTER: FilterOption = {
  filter: "ADJUSTMENTS",
  slug: "ajustes",
  label: "Ajustes",
};

function TransactionTypeIcon({ type }: { type: WalletTransactionType }) {
  switch (type) {
    case "FARE_CHARGE":
      return (
        <span
          aria-hidden="true"
          className="text-brand flex size-10 shrink-0 items-center justify-center rounded-full bg-[#e4ebf0]"
        >
          <Ship className="size-[18px]" />
        </span>
      );
    case "TOPUP_CASH":
    case "TOPUP_ONLINE":
      return (
        <span
          aria-hidden="true"
          className="bg-success-bg text-success-ink flex size-10 shrink-0 items-center justify-center rounded-full"
        >
          <Plus className="size-5 stroke-[2.5]" />
        </span>
      );
    case "REFUND":
      return (
        <span
          aria-hidden="true"
          className="bg-warning-bg text-warning-ink flex size-10 shrink-0 items-center justify-center rounded-full"
        >
          <Undo2 className="size-[18px]" />
        </span>
      );
    case "ADJUSTMENT":
    default:
      return (
        <span
          aria-hidden="true"
          className="bg-surface text-ink-muted flex size-10 shrink-0 items-center justify-center rounded-full"
        >
          <SlidersHorizontal className="size-[18px]" />
        </span>
      );
  }
}

export function TransactionHistory({
  items,
  activeFilter,
  showAdjustmentsFilter,
}: {
  items: WalletTransactionRowView[];
  activeFilter: WalletTransactionFilter;
  showAdjustmentsFilter: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const filters = showAdjustmentsFilter ? [...BASE_FILTERS, ADJUSTMENT_FILTER] : BASE_FILTERS;

  function handleSelectFilter(option: FilterOption) {
    if (option.filter === activeFilter) return;
    const href =
      option.filter === "ALL" ? "/pasajero/saldo" : `/pasajero/saldo?tipo=${option.slug}`;
    startTransition(() => {
      router.push(href, { scroll: false });
    });
  }

  return (
    <section aria-labelledby="movements-heading" className="flex flex-col gap-3">
      <h2 id="movements-heading" className="sr-only">
        Movimientos
      </h2>

      {/* Filtros tipo chip accesibles */}
      <div
        role="group"
        aria-label="Filtrar movimientos"
        className="flex flex-wrap gap-2"
        aria-busy={isPending}
      >
        {filters.map((option) => {
          const isActive = option.filter === activeFilter;
          return (
            <button
              key={option.filter}
              type="button"
              aria-pressed={isActive}
              onClick={() => handleSelectFilter(option)}
              className={
                "pressable focus-visible:ring-brand-accent/40 min-h-10 cursor-pointer touch-manipulation rounded-full px-3.5 text-sm font-bold transition-[background-color,border-color,color] duration-150 outline-none focus-visible:ring-4 " +
                (isActive
                  ? "border-brand bg-brand border text-white"
                  : "border-line-strong text-ink hover:border-brand/50 border bg-white")
              }
            >
              {option.label}
            </button>
          );
        })}
      </div>

      {/* Lista agrupada por día */}
      {items.length === 0 ? (
        <div className="border-line text-ink-muted rounded-2xl border bg-white p-6 text-center text-sm shadow-[0_1px_2px_rgb(15_36_51/0.04)]">
          {activeFilter === "ALL"
            ? "Aún no tienes movimientos."
            : "No hay movimientos en esta categoría."}
        </div>
      ) : (
        <ol
          className={
            "flex flex-col gap-2 transition-opacity duration-150 " +
            (isPending ? "opacity-65" : "opacity-100")
          }
        >
          {items.map((item, index) => {
            const showDay = index === 0 || items[index - 1]?.dayLabel !== item.dayLabel;
            const isOpen = expandedId === item.id;

            return (
              <li key={item.id} className="flex flex-col gap-1.5">
                {showDay && (
                  <p className="text-ink-muted px-0.5 pt-2 text-[13px] font-bold">
                    {item.dayLabel}
                  </p>
                )}

                <div className="border-line overflow-hidden rounded-[14px] border bg-white shadow-[0_1px_2px_rgb(15_36_51/0.04)]">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setExpandedId(isOpen ? null : item.id)}
                    className="pressable focus-visible:ring-brand-accent/40 flex w-full cursor-pointer touch-manipulation items-center gap-3 px-3.5 py-3 text-left outline-none focus-visible:ring-4 focus-visible:ring-inset"
                  >
                    <TransactionTypeIcon type={item.type} />

                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="text-ink truncate text-[15px] leading-snug font-bold">
                        {item.title}
                      </span>
                      <span className="text-ink-muted truncate text-[13px]">
                        {item.timeLabel} · {item.subtitle}
                      </span>
                    </span>

                    <span className="flex shrink-0 flex-col items-end gap-0.5">
                      <span
                        className={
                          "text-base font-bold tabular-nums " +
                          (item.isPositive ? "text-success-ink" : "text-ink")
                        }
                      >
                        {item.amountText}
                      </span>
                      <span className="text-ink-muted text-xs tabular-nums">
                        saldo {item.balanceAfterText}
                      </span>
                    </span>

                    <ChevronDown
                      aria-hidden="true"
                      className={
                        "text-ink-muted size-4 shrink-0 transition-transform duration-150 motion-reduce:transition-none " +
                        (isOpen ? "rotate-180" : "rotate-0")
                      }
                    />
                  </button>

                  {isOpen && (
                    <div className="appear flex flex-col gap-2.5 border-t border-[#e4ebf0] px-3.5 py-3 text-[13px]">
                      <p className="text-ink leading-relaxed">{item.detail}</p>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-ink-muted font-mono text-xs">
                          Folio {item.shortFolio}
                        </span>
                        <Link
                          href={`/movimientos/${item.id}`}
                          className="text-brand-accent decoration-brand-accent/40 hover:decoration-brand-accent focus-visible:ring-brand-accent/40 inline-flex min-h-9 cursor-pointer touch-manipulation items-center gap-1.5 rounded font-bold underline underline-offset-4 outline-none focus-visible:ring-2"
                        >
                          <ReceiptText className="size-4" aria-hidden="true" />
                          Ver comprobante
                        </Link>
                      </div>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
