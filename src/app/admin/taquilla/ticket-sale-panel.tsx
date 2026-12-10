"use client";

import { Banknote, Minus, Plus, Printer, RotateCcw } from "lucide-react";
import { useActionState, useState } from "react";

import type { TicketOfficeDepartureView } from "@/application/boarding/ticket-office-queries";
import { CASH_RECEIVED_INPUT_PROPS } from "@/domain/shared/input-limits";

import { sellTicketsAction, type TicketSaleState } from "./actions";

const currency = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
const peso = (cents: number) => currency.format(cents / 100);

const QUICK_CASH_VALUES = [
  { label: "Exacto", value: "EXACT" as const },
  { label: "$20", value: 20 },
  { label: "$50", value: 50 },
  { label: "$100", value: 100 },
  { label: "$200", value: 200 },
];

function fareDisplayLabel(fare: TicketOfficeDepartureView["fares"][number]): {
  label: string;
  note: string | null;
} {
  if (fare.category === "VEHICLE") {
    return { label: fare.vehicleTypeName ?? "Vehículo", note: null };
  }
  switch (fare.category) {
    case "GENERAL":
      return { label: "General", note: null };
    case "STUDENT":
      return { label: "Estudiante", note: "con credencial vigente" };
    case "INAPAM":
      return { label: "INAPAM", note: "con credencial vigente" };
    case "PEDESTRIAN":
      return { label: "Peatón", note: null };
    default:
      return { label: fare.category, note: null };
  }
}

import type { VesselKind } from "@/domain/fares/fare";

export function TicketSalePanel({
  vesselKind,
  departure,
  cancelledBoardingIds,
}: {
  vesselKind: VesselKind;
  departure: TicketOfficeDepartureView | null;
  cancelledBoardingIds: string[];
}) {
  const [state, formAction, pending] = useActionState<TicketSaleState, FormData>(
    sellTicketsAction,
    { status: "idle" },
  );
  const [counts, setCounts] = useState<Record<string, number>>(() => {
    const firstId = departure?.fares[0]?.id;
    return firstId ? { [firstId]: 1 } : {};
  });
  const [cashMode, setCashMode] = useState<"EXACT" | "PRESET" | "CUSTOM">("EXACT");
  const [cashPresetPesos, setCashPresetPesos] = useState<number>(20);
  const [customCashInput, setCustomCashInput] = useState<string>("");
  const [dismissedSaleId, setDismissedSaleId] = useState<string | null>(null);

  const showingSuccess =
    state.status === "success" && state.confirmation.saleId !== dismissedSaleId;

  if (!departure) {
    return (
      <section className="border-line flex flex-col gap-3 rounded-2xl border bg-white p-5 shadow-xs">
        <div className="flex items-center gap-2">
          <Banknote className="text-brand-accent size-5" aria-hidden="true" />
          <h2 className="font-heading text-ink text-xl font-bold">
            Venta en efectivo (sin celular)
          </h2>
        </div>
        <p className="text-ink-muted text-sm">
          {vesselKind === "FERRY"
            ? "No hay transbordador abordando en este muelle."
            : "No hay lancha abordando en este muelle."}
        </p>
        {showingSuccess && state.status === "success" && (
          <TicketSaleResult
            confirmation={state.confirmation}
            cancelledBoardingIds={cancelledBoardingIds}
            onNewSale={() => setDismissedSaleId(state.confirmation.saleId)}
          />
        )}
      </section>
    );
  }

  const availableSeats = Math.max(0, departure.passengerCapacity - departure.occupiedSeats);
  const maxTickets = Math.min(departure.maxTicketsPerSale, availableSeats);

  // Conteos activos solo sobre las tarifas vigentes de esta salida.
  const fareLines = departure.fares.map((fare) => {
    const { label, note } = fareDisplayLabel(fare);
    return {
      ...fare,
      label,
      note,
      qty: counts[fare.id] ?? 0,
    };
  });

  const totalTickets = fareLines.reduce((sum, line) => sum + line.qty, 0);
  const totalCents = fareLines.reduce((sum, line) => sum + line.qty * line.amountCents, 0);

  const receivedCents =
    cashMode === "EXACT"
      ? totalCents
      : cashMode === "PRESET"
        ? cashPresetPesos * 100
        : (() => {
            const parsed = Number.parseFloat(customCashInput);
            return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed * 100) : 0;
          })();

  const changeCents = Math.max(0, receivedCents - totalCents);
  const cashInsufficient = totalTickets > 0 && receivedCents < totalCents;
  const exceedsLimit = totalTickets > maxTickets;
  const cannotSell =
    pending || totalTickets === 0 || maxTickets === 0 || cashInsufficient || exceedsLimit;

  function adjustQty(fareId: string, delta: -1 | 1) {
    setCounts((prev) => {
      const current = prev[fareId] ?? 0;
      if (delta === -1) {
        return { ...prev, [fareId]: Math.max(0, current - 1) };
      }
      const currentTotal = departure!.fares.reduce((sum, f) => sum + (prev[f.id] ?? 0), 0);
      if (currentTotal >= maxTickets) return prev;
      return { ...prev, [fareId]: current + 1 };
    });
  }

  function resetForNewSale(saleId: string) {
    setDismissedSaleId(saleId);
    const firstId = departure?.fares[0]?.id;
    setCounts(firstId ? { [firstId]: 1 } : {});
    setCashMode("EXACT");
    setCustomCashInput("");
  }

  return (
    <section
      aria-label="Venta en taquilla"
      className="border-line flex flex-col gap-4 rounded-2xl border bg-white p-5 shadow-xs"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 print:hidden">
        <div>
          <div className="flex items-center gap-2">
            <Banknote className="text-brand-accent size-5" aria-hidden="true" />
            <h2 className="font-heading text-ink text-xl font-bold">
              Venta en efectivo (sin celular)
            </h2>
          </div>
          <p className="text-ink-muted mt-0.5 text-xs">
            {departure.vesselName} → {departure.destinationDockName} · quedan{" "}
            <strong className="text-ink tabular-nums">{availableSeats}</strong> lugares (máx.{" "}
            {departure.maxTicketsPerSale} por venta)
          </p>
        </div>
      </div>

      {showingSuccess && state.status === "success" ? (
        <TicketSaleResult
          confirmation={state.confirmation}
          cancelledBoardingIds={cancelledBoardingIds}
          onNewSale={() => resetForNewSale(state.confirmation.saleId)}
        />
      ) : fareLines.length === 0 ? (
        <p role="alert" className="bg-danger-bg text-danger-ink rounded-xl p-3 text-sm font-bold">
          No hay tarifas vigentes configuradas para esta embarcación.
        </p>
      ) : (
        <form action={formAction} className="flex flex-col gap-4 print:hidden">
          <input type="hidden" name="vesselKind" value={vesselKind} />
          {/* Entradas ocultas: un campo "ticket" por cada boleto seleccionado */}
          {fareLines.flatMap((line) =>
            Array.from({ length: line.qty }, (_, index) => (
              <input key={`${line.id}-${index}`} type="hidden" name="ticket" value={line.id} />
            )),
          )}

          <div className="divide-line divide-y">
            {fareLines.map((line) => (
              <div
                key={line.id}
                className="flex flex-wrap items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
              >
                <div>
                  <p className="text-ink text-base font-bold">{line.label}</p>
                  <p className="text-ink-muted text-xs tabular-nums">
                    {peso(line.amountCents)} c/u{line.note ? ` · ${line.note}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => adjustQty(line.id, -1)}
                    disabled={pending || line.qty === 0}
                    aria-label={`Quitar uno de ${line.label}`}
                    className="border-line-strong text-ink hover:bg-surface flex size-11 cursor-pointer items-center justify-center rounded-xl border bg-white disabled:opacity-40"
                  >
                    <Minus className="size-4" aria-hidden="true" />
                  </button>
                  <span
                    aria-label={`Cantidad de ${line.label}`}
                    className="font-heading text-ink w-9 text-center text-xl font-bold tabular-nums"
                  >
                    {line.qty}
                  </span>
                  <button
                    type="button"
                    onClick={() => adjustQty(line.id, 1)}
                    disabled={pending || totalTickets >= maxTickets}
                    aria-label={`Agregar uno de ${line.label}`}
                    className="border-line-strong text-ink hover:bg-surface flex size-11 cursor-pointer items-center justify-center rounded-xl border bg-white disabled:opacity-40"
                  >
                    <Plus className="size-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <p className="text-ink-muted text-xs">
            Estudiante e INAPAM: pide la credencial física vigente antes de cobrar.
          </p>

          <div className="space-y-2">
            <span className="text-ink block text-sm font-bold">Efectivo recibido</span>
            <div role="group" aria-label="Efectivo recibido" className="flex flex-wrap gap-2">
              {QUICK_CASH_VALUES.map((option) => {
                const selected =
                  option.value === "EXACT"
                    ? cashMode === "EXACT"
                    : cashMode === "PRESET" && cashPresetPesos === option.value;
                return (
                  <button
                    key={option.label}
                    type="button"
                    onClick={() => {
                      if (option.value === "EXACT") {
                        setCashMode("EXACT");
                      } else {
                        setCashMode("PRESET");
                        setCashPresetPesos(option.value);
                      }
                    }}
                    className={`min-h-11 cursor-pointer rounded-xl px-4 text-sm font-bold transition-colors ${
                      selected
                        ? "bg-brand border-brand border-2 text-white"
                        : "border-line-strong text-ink hover:bg-surface border bg-white"
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
              <input
                {...CASH_RECEIVED_INPUT_PROPS}
                aria-label="Otro efectivo recibido"
                placeholder="Otro $"
                value={customCashInput}
                onFocus={() => setCashMode("CUSTOM")}
                onChange={(e) => {
                  setCashMode("CUSTOM");
                  setCustomCashInput(e.target.value);
                }}
                className={`border-line-strong text-ink min-h-11 w-28 rounded-xl border bg-white px-3 text-sm font-bold tabular-nums outline-none ${
                  cashMode === "CUSTOM" ? "border-brand ring-brand/20 ring-2" : ""
                }`}
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div className="bg-surface rounded-xl p-3">
              <span className="text-ink-muted block text-xs font-semibold">Total</span>
              <span className="font-heading text-ink text-xl font-bold tabular-nums sm:text-2xl">
                {peso(totalCents)}
              </span>
            </div>
            <div className="bg-surface rounded-xl p-3">
              <span className="text-ink-muted block text-xs font-semibold">Recibido</span>
              <span className="font-heading text-ink text-xl font-bold tabular-nums sm:text-2xl">
                {peso(receivedCents)}
              </span>
            </div>
            <div
              className={`rounded-xl p-3 ${
                cashInsufficient ? "bg-danger-bg text-danger-ink" : "bg-success-bg text-success-ink"
              }`}
            >
              <span className="block text-xs font-semibold">Cambio</span>
              <span className="font-heading text-xl font-bold tabular-nums sm:text-2xl">
                {peso(changeCents)}
              </span>
            </div>
          </div>

          {cashInsufficient && (
            <p role="alert" className="text-danger-ink text-sm font-bold">
              El efectivo recibido no alcanza para cubrir el total.
            </p>
          )}

          {state.status === "error" && (
            <p
              role="alert"
              className="bg-danger-bg text-danger-ink rounded-xl p-3 text-sm font-bold"
            >
              {state.message}
            </p>
          )}

          <button
            type="submit"
            disabled={cannotSell}
            className="pressable bg-brand-accent hover:bg-brand min-h-13 cursor-pointer rounded-xl px-5 text-base font-bold text-white disabled:cursor-not-allowed disabled:opacity-45"
          >
            {pending
              ? "Registrando venta…"
              : `Cobrar y asignar ${totalTickets} ${totalTickets === 1 ? "lugar" : "lugares"}`}
          </button>
        </form>
      )}
    </section>
  );
}

function TicketSaleResult({
  confirmation,
  cancelledBoardingIds,
  onNewSale,
}: {
  confirmation: Extract<TicketSaleState, { status: "success" }>["confirmation"];
  cancelledBoardingIds: string[];
  onNewSale: () => void;
}) {
  const cancelledIds = new Set(cancelledBoardingIds);
  const hasCancelledTickets = confirmation.tickets.some((ticket) =>
    cancelledIds.has(ticket.boardingId),
  );

  return (
    <article
      role="status"
      aria-label="Venta registrada"
      className="bg-success-bg/70 text-success-ink space-y-4 rounded-2xl border-2 border-[#1e6b3a] p-5 print:border-0 print:bg-white print:p-0 print:text-black"
    >
      <div className="print:hidden">
        <p className="font-heading text-xl font-bold">
          Venta registrada · entrega los boletos ({peso(confirmation.totalCents)})
        </p>
        <p className="mt-0.5 text-sm">
          {confirmation.vesselName} → {confirmation.destinationDockName} · se suma al corte de caja
          del turno.
        </p>
      </div>

      {hasCancelledTickets && (
        <p
          role="status"
          className="bg-warning-bg text-warning-ink rounded-xl p-2.5 text-sm font-bold print:hidden"
        >
          Abordaje cancelado.
        </p>
      )}

      <div className="flex flex-wrap gap-3">
        {confirmation.tickets.map((ticket) => {
          const cancelled = cancelledIds.has(ticket.boardingId);
          return (
            <div
              key={ticket.boardingId}
              className={`print-ticket-block border-brand text-ink flex min-w-[180px] flex-1 flex-col gap-1 rounded-2xl border-2 border-dashed bg-white p-4 sm:flex-none ${
                cancelled ? "opacity-60" : ""
              }`}
            >
              <span
                className="text-ink-muted font-mono text-xs font-bold"
                aria-label="Código del boleto"
              >
                BOLETO {ticket.ticketCode}
              </span>
              <span className="font-heading text-3xl font-bold tabular-nums">
                Lugar {ticket.seatNumber}
              </span>
              <span className="text-xs font-semibold">
                {confirmation.vesselName} → {confirmation.destinationDockName}
              </span>
              <span className="text-ink-muted text-xs">
                {categoryLabel(ticket.fareCategory)} · {peso(ticket.amountCents)}
                {cancelled && <strong className="text-danger-ink ml-1">(Cancelado)</strong>}
              </span>
            </div>
          );
        })}
      </div>

      {confirmation.departureClosed && (
        <p className="text-sm font-bold print:hidden">
          La embarcación se llenó y se cerró su abordaje.
        </p>
      )}

      <div className="flex flex-wrap gap-2 print:hidden">
        <button
          type="button"
          onClick={() => window.print()}
          className="border-line-strong text-ink hover:bg-surface inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border bg-white px-4 text-sm font-bold"
        >
          <Printer className="size-4" aria-hidden="true" />
          Imprimir boletos
        </button>
        <button
          type="button"
          onClick={onNewSale}
          className="bg-brand hover:bg-brand-hover inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-4 text-sm font-bold text-white"
        >
          <RotateCcw className="size-4" aria-hidden="true" />
          Nueva venta
        </button>
      </div>
    </article>
  );
}

function categoryLabel(category: string): string {
  const labels: Record<string, string> = {
    GENERAL: "General",
    STUDENT: "Estudiante",
    INAPAM: "INAPAM",
    PEDESTRIAN: "Peatón",
    VEHICLE: "Vehículo",
  };
  return labels[category] ?? category;
}
