"use client";

import { ChevronDown, XCircle } from "lucide-react";
import { startTransition, useActionState, useState } from "react";

import type { CancellableBoardingView } from "@/application/boarding/ticket-office-queries";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { VesselKind } from "@/domain/fares/fare";

import { cancelBoardingAction, type CancelBoardingState } from "./actions";

const currency = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
const peso = (cents: number) => currency.format(cents / 100);

const timeFormat = new Intl.DateTimeFormat("es-MX", {
  timeZone: "America/Mexico_City",
  hour: "2-digit",
  minute: "2-digit",
});

const CATEGORY_LABELS: Record<string, string> = {
  GENERAL: "General",
  STUDENT: "Estudiante",
  INAPAM: "INAPAM",
  PEDESTRIAN: "Peatón",
  VEHICLE: "Vehículo",
};

function refundOutcomeLabel(item: {
  vesselKind: VesselKind;
  departureStatus: string;
  paymentMethod: "BALANCE" | "CASH";
  amountCents: number;
}): { text: string; noRefund: boolean } {
  if (item.vesselKind === "FERRY") {
    return { text: "Sin devolución: en el transbordador no se reembolsa", noRefund: true };
  }
  if (item.departureStatus === "BOARDING_CLOSED") {
    return { text: "Sin devolución: el abordaje ya cerró", noRefund: true };
  }
  if (item.paymentMethod === "CASH") {
    return { text: `Se devolverán ${peso(item.amountCents)} en efectivo`, noRefund: false };
  }
  return { text: `Se reembolsarán ${peso(item.amountCents)} a su saldo`, noRefund: false };
}

export function CancellableBoardings({
  items,
  cancellationMessage,
  onBoardingCancelled,
}: {
  items: CancellableBoardingView[];
  cancellationMessage: string | null;
  onBoardingCancelled: (boardingId: string, message: string) => void;
}) {
  return (
    <section
      aria-label="Abordajes de la salida"
      className="border-line flex flex-col gap-3 rounded-2xl border bg-white p-5 shadow-xs print:hidden"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="font-heading text-ink text-xl font-bold">Abordajes de la salida</h2>
          <p className="text-ink-muted text-xs">
            Lancha: con devolución mientras aborda o en apartados; sin devolución si el abordaje ya
            cerró. Transbordador: solo mientras aborda y sin devolución.
          </p>
        </div>
        <span className="bg-surface text-ink-muted rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums">
          {items.length} activos
        </span>
      </div>

      {cancellationMessage && (
        <p
          role="status"
          className="bg-success-bg text-success-ink rounded-xl p-3 text-sm font-bold"
        >
          {cancellationMessage}
        </p>
      )}

      {items.length === 0 ? (
        <p className="text-ink-muted text-sm">No hay abordajes activos que se puedan cancelar.</p>
      ) : (
        <ul className="divide-line divide-y">
          {items.map((item) => {
            const folio = item.ticketCode ?? `ABD-${item.id.slice(0, 6).toUpperCase()}`;
            const outcome = refundOutcomeLabel(item);
            return (
              <li key={item.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="bg-brand/10 text-brand rounded-lg px-2 py-0.5 font-mono text-xs font-bold tabular-nums">
                      Lugar {item.seatNumber}
                    </span>
                    <span className="text-ink font-bold">
                      {item.passengerName ?? "Sin cuenta (boleto)"}
                    </span>
                    <span className="bg-surface text-ink rounded-full px-2 py-0.5 text-xs font-semibold">
                      {item.vesselKind === "FERRY" ? "Transbordador" : "Lancha"}
                    </span>
                    {item.departureStatus === "BOARDING_CLOSED" && (
                      <span className="bg-warning-bg text-warning-ink rounded-full px-2 py-0.5 text-xs font-bold">
                        Abordaje cerrado
                      </span>
                    )}
                    {item.departureStatus === "QUEUED" && (
                      <span className="rounded-full bg-sky-100 px-2 py-0.5 text-xs font-bold text-sky-900">
                        Apartado en fila
                      </span>
                    )}
                    <span className="text-ink-muted text-xs">
                      · {CATEGORY_LABELS[item.fareCategory] ?? item.fareCategory} ·{" "}
                      {item.vesselName} → {item.destinationDockName}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-ink font-bold tabular-nums">
                      {peso(item.amountCents)}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 font-bold ${
                        item.paymentMethod === "CASH"
                          ? "bg-warning-bg text-warning-ink"
                          : "bg-sky-100 text-sky-900"
                      }`}
                    >
                      {item.paymentMethod === "CASH" ? "Efectivo" : "Saldo (QR)"}
                    </span>
                    <span className="text-ink-muted tabular-nums">
                      {timeFormat.format(new Date(item.createdAt))}
                    </span>
                    <span className="text-ink-muted font-mono">{folio}</span>
                  </div>
                </div>

                <p
                  className={`mt-1.5 text-xs font-semibold ${
                    outcome.noRefund ? "text-warning-ink" : "text-ink-muted"
                  }`}
                >
                  {outcome.text}
                </p>

                <details className="group mt-1">
                  <summary className="text-danger-ink inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-xs font-bold hover:underline">
                    <XCircle className="size-4" aria-hidden="true" />
                    Cancelar este abordaje
                    <ChevronDown
                      className="size-4 transition-transform group-open:rotate-180"
                      aria-hidden="true"
                    />
                  </summary>
                  <CancelBoardingForm
                    item={item}
                    outcomeText={outcome.text}
                    onBoardingCancelled={onBoardingCancelled}
                  />
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function CancelBoardingForm({
  item,
  outcomeText,
  onBoardingCancelled,
}: {
  item: CancellableBoardingView;
  outcomeText: string;
  onBoardingCancelled: (boardingId: string, message: string) => void;
}) {
  const [reason, setReason] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);

  const [state, formAction, pending] = useActionState<CancelBoardingState, FormData>(
    async (previousState, formData) => {
      const result = await cancelBoardingAction(previousState, formData);
      if (result.status === "success") {
        setConfirmOpen(false);
        onBoardingCancelled(result.boardingId, result.message);
      } else {
        setConfirmOpen(false);
      }
      return result;
    },
    { status: "idle" },
  );

  const trimmedReason = reason.trim();
  const passengerLabel = item.passengerName ?? "Sin cuenta (boleto)";

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!trimmedReason || pending) return;
    setConfirmOpen(true);
  }

  function handleConfirm() {
    if (!trimmedReason || pending) return;
    const formData = new FormData();
    formData.set("boardingId", item.id);
    formData.set("reason", trimmedReason);
    startTransition(() => {
      formAction(formData);
    });
  }

  return (
    <>
      <form
        onSubmit={handleSubmit}
        className="bg-danger-bg/50 border-danger-ink/25 mt-2 flex flex-col gap-2.5 rounded-xl border p-3 sm:flex-row sm:items-end"
      >
        <input type="hidden" name="boardingId" value={item.id} />
        <label
          htmlFor={`motivo-${item.id}`}
          className="text-danger-ink flex flex-1 flex-col gap-1 text-xs font-bold"
        >
          Motivo obligatorio ({outcomeText.toLowerCase()})
          <input
            id={`motivo-${item.id}`}
            name="reason"
            required
            maxLength={500}
            disabled={pending}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Ej. Error de captura o el pasajero desistió"
            className="border-danger-ink/30 text-ink min-h-11 rounded-lg border bg-white px-3 text-sm font-normal"
          />
        </label>
        <button
          type="submit"
          disabled={pending || trimmedReason.length === 0}
          className="bg-danger-ink min-h-11 cursor-pointer rounded-xl px-4 text-sm font-bold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {pending ? "Cancelando…" : "Cancelar abordaje"}
        </button>
        {state.status !== "idle" && (
          <p
            role={state.status === "error" ? "alert" : "status"}
            className={`text-xs font-bold ${
              state.status === "error" ? "text-danger-ink" : "text-success-ink"
            }`}
          >
            {state.message}
          </p>
        )}
      </form>

      <ConfirmDialog
        open={confirmOpen}
        tone="danger"
        pending={pending}
        title="¿Confirmar cancelación del abordaje?"
        description={`Lugar ${item.seatNumber} · ${passengerLabel}. ${outcomeText}. Motivo: ${trimmedReason}.`}
        confirmLabel="Confirmar cancelación"
        cancelLabel="Volver"
        onConfirm={handleConfirm}
        onCancel={() => setConfirmOpen(false)}
      />
    </>
  );
}
