"use client";

import { AlertTriangle, Minus, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";

import type { PassengerTripTicket } from "@/application/boarding/boarding-queries";
import { pickBoardingsToCancel } from "@/domain/boarding/passenger-cancellation";
import type { VesselKind } from "@/domain/fares/fare";

import { cancelMyTicketsAction } from "./viajes-activos-actions";

const currency = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });

export interface CancelTicketsDialogProps {
  open: boolean;
  saleId: string;
  vesselName: string;
  vesselKind?: VesselKind;
  routeLabel: string;
  tickets: PassengerTripTicket[];
  refund: boolean;
  onClose: () => void;
  onCancelled?: (result: {
    cancelledCount: number;
    refundCents: number;
    remainingCount: number;
    message: string;
  }) => void;
}

/**
 * Diálogo modal accesible sobre `<dialog>` nativo para que el pasajero cancele 1…N boletos
 * de una compra con QR (lancha o transbordador).
 */
export function CancelTicketsDialog({
  open,
  saleId,
  vesselName,
  vesselKind = "BOAT",
  routeLabel,
  tickets,
  refund,
  onClose,
  onCancelled,
}: CancelTicketsDialogProps) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const descriptionId = useId();

  const [count, setCount] = useState(1);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successResult, setSuccessResult] = useState<{
    message: string;
    remainingCount: number;
  } | null>(null);
  const [pending, startTransition] = useTransition();

  const maxCount = Math.max(1, tickets.length);
  const safeCount = Math.min(Math.max(1, count), maxCount);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (document.activeElement instanceof HTMLElement) {
        previousFocusRef.current = document.activeElement;
      }
      queueMicrotask(() => {
        setCount(1);
        setErrorMessage(null);
        setSuccessResult(null);
      });
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
      previousFocusRef.current?.focus();
      previousFocusRef.current = null;
    }
  }, [open, saleId]);

  if (!open) {
    return <dialog ref={dialogRef} className="hidden" aria-hidden="true" />;
  }

  const selectedTickets = tickets.length > 0 ? pickBoardingsToCancel(tickets, safeCount) : [];
  const refundCents = selectedTickets.reduce((sum, ticket) => sum + ticket.amountCents, 0);
  const selectedVehicles = selectedTickets
    .map((ticket) => ticket.vehicleLabel)
    .filter((label): label is string => Boolean(label));
  const isFerry = vesselKind === "FERRY";

  function handleConfirm() {
    setErrorMessage(null);
    startTransition(async () => {
      const res = await cancelMyTicketsAction({ saleId, count: safeCount });
      if (!res.ok) {
        setErrorMessage(res.message);
        return;
      }
      setSuccessResult({ message: res.message, remainingCount: res.remainingCount });
      router.refresh();
      onCancelled?.({
        cancelledCount: res.cancelledCount,
        refundCents: res.refundCents,
        remainingCount: res.remainingCount,
        message: res.message,
      });
    });
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) onClose();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current && !pending) {
          onClose();
        }
      }}
      className="border-line text-ink m-auto w-[min(92vw,440px)] rounded-2xl border bg-white p-6 shadow-xl backdrop:bg-[#0f2433]/55 backdrop:backdrop-blur-[2px] motion-reduce:transition-none"
    >
      <div className="flex flex-col gap-4">
        <div>
          <h2 id={titleId} className="font-heading text-ink text-lg leading-snug font-bold">
            Cancelar boletos
          </h2>
          <p id={descriptionId} className="text-ink-muted mt-1 text-sm">
            {vesselName} · {routeLabel}
          </p>
        </div>

        {successResult ? (
          <>
            <div
              role="status"
              aria-label="Resultado de cancelación"
              className="border-success-ink/25 bg-success-bg text-success-ink rounded-xl border px-4 py-3 text-sm font-bold"
            >
              {successResult.message}
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="pressable bg-brand hover:bg-brand-hover focus-visible:ring-brand-accent/40 inline-flex min-h-11 w-full cursor-pointer touch-manipulation items-center justify-center rounded-xl px-5 text-sm font-bold text-white outline-none focus-visible:ring-4 sm:w-auto"
              >
                Listo
              </button>
            </div>
          </>
        ) : (
          <>
            {/* Selector de cantidad 1…N */}
            <div className="border-line bg-surface flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3">
              <div>
                <p className="text-ink text-sm font-bold">¿Cuántos boletos cancelas?</p>
                <p className="text-ink-muted text-xs">
                  Tienes {tickets.length}{" "}
                  {tickets.length === 1 ? "boleto activo" : "boletos activos"}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={pending || safeCount <= 1}
                  aria-label="Disminuir boletos a cancelar"
                  onClick={() => setCount((c) => Math.max(1, c - 1))}
                  className="border-line-strong text-ink focus-visible:ring-brand-accent/40 flex size-11 cursor-pointer touch-manipulation items-center justify-center rounded-xl border bg-white outline-none hover:bg-white focus-visible:ring-4 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Minus className="size-5" aria-hidden="true" />
                </button>
                <span
                  aria-live="polite"
                  aria-label="Boletos a cancelar"
                  className="font-heading text-ink min-w-8 text-center text-xl font-bold tabular-nums"
                >
                  {safeCount}
                </span>
                <button
                  type="button"
                  disabled={pending || safeCount >= maxCount}
                  aria-label="Aumentar boletos a cancelar"
                  onClick={() => setCount((c) => Math.min(maxCount, c + 1))}
                  className="border-line-strong text-ink focus-visible:ring-brand-accent/40 flex size-11 cursor-pointer touch-manipulation items-center justify-center rounded-xl border bg-white outline-none hover:bg-white focus-visible:ring-4 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Plus className="size-5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <p className="text-ink-muted text-xs">Se cancelan primero los boletos más baratos.</p>

            {refund ? (
              <div className="border-success-ink/25 bg-success-bg text-success-ink rounded-xl border px-4 py-3 text-sm font-bold tabular-nums">
                Te reembolsamos {currency.format(refundCents / 100)} a tu saldo
              </div>
            ) : isFerry ? (
              <div className="bg-warning-bg text-warning-ink flex items-start gap-2.5 rounded-xl border border-amber-300 px-3.5 py-3 text-sm font-semibold">
                <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
                <div className="space-y-1">
                  <p className="tabular-nums">
                    En el transbordador no hay reembolso: perderás{" "}
                    {currency.format(refundCents / 100)}.
                  </p>
                  {selectedVehicles.map((vehicleLabel, index) => (
                    <p key={`${vehicleLabel}-${index}`}>
                      Se cancela también el lugar de tu {vehicleLabel}.
                    </p>
                  ))}
                </div>
              </div>
            ) : (
              <div className="bg-warning-bg text-warning-ink flex items-start gap-2.5 rounded-xl border border-amber-300 px-3.5 py-3 text-sm font-semibold">
                <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
                <p>
                  El abordaje ya cerró: no hay reembolso. El chofer podrá avisar que hay un lugar
                  libre.
                </p>
              </div>
            )}

            {errorMessage && (
              <p
                role="alert"
                aria-label="Error al cancelar boletos"
                className="border-danger-ink/30 bg-danger-bg text-danger-ink rounded-xl border px-3.5 py-2.5 text-sm font-bold"
              >
                {errorMessage}
              </p>
            )}

            <div className="mt-1 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={pending}
                onClick={onClose}
                className="pressable border-line-strong text-ink hover:bg-surface focus-visible:ring-brand-accent/40 inline-flex min-h-11 cursor-pointer touch-manipulation items-center justify-center rounded-xl border bg-white px-4 text-sm font-bold outline-none focus-visible:ring-4 disabled:opacity-50"
              >
                Volver
              </button>
              <button
                type="button"
                disabled={pending || tickets.length === 0}
                aria-busy={pending}
                onClick={handleConfirm}
                className="pressable inline-flex min-h-11 cursor-pointer touch-manipulation items-center justify-center rounded-xl bg-[#b91c1c] px-4 text-sm font-bold text-white outline-none hover:bg-[#991b1b] focus-visible:ring-4 focus-visible:ring-[#b91c1c]/40 disabled:opacity-50"
              >
                {pending
                  ? "Cancelando…"
                  : !refund && isFerry
                    ? "Cancelar sin reembolso"
                    : `Cancelar ${safeCount} ${safeCount === 1 ? "boleto" : "boletos"}`}
              </button>
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
