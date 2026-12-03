"use client";

import { CheckCircle2, Lock, Printer } from "lucide-react";
import { useActionState, useState } from "react";

import { closeCashShiftAction, type CloseShiftState } from "./actions";

const currency = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
const formatPesos = (cents: number) => currency.format(cents / 100);

export function CloseShiftButton({
  hasOpenShift,
  expectedCents = 0,
}: {
  hasOpenShift: boolean;
  expectedCents?: number;
}) {
  const [state, formAction, pending] = useActionState<CloseShiftState, FormData>(
    closeCashShiftAction,
    { status: "idle" },
  );
  const [countedInput, setCountedInput] = useState(() => (expectedCents / 100).toFixed(2));
  const [note, setNote] = useState("");

  const parsedCounted = Number.parseFloat(countedInput);
  const countedCents =
    Number.isFinite(parsedCounted) && parsedCounted >= 0
      ? Math.round(parsedCounted * 100)
      : expectedCents;
  const diffCents = countedCents - expectedCents;
  const hasDiff = diffCents !== 0;
  const missingNote = hasDiff && note.trim().length === 0;

  return (
    <div className="space-y-4">
      {hasOpenShift && (
        <form
          action={formAction}
          onSubmit={(event) => {
            if (missingNote) {
              event.preventDefault();
              return;
            }
            if (
              !window.confirm(
                "¿Cerrar el turno de caja? La siguiente operación en efectivo abrirá uno nuevo.",
              )
            ) {
              event.preventDefault();
            }
          }}
          className="flex flex-col gap-4 print:hidden"
        >
          <div>
            <label htmlFor="counted-cash" className="text-ink block text-sm font-bold">
              Efectivo contado en caja (MXN)
            </label>
            <input
              id="counted-cash"
              name="countedCash"
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              value={countedInput}
              onChange={(e) => setCountedInput(e.target.value)}
              className="border-line-strong text-ink focus:border-brand focus:ring-brand/20 mt-1.5 min-h-12 w-full rounded-xl border bg-white px-3.5 text-lg font-bold tabular-nums outline-none focus:ring-3"
            />
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div className="bg-surface rounded-xl p-3">
              <span className="text-ink-muted block text-xs font-semibold">Esperado</span>
              <span className="font-heading text-ink text-lg font-bold tabular-nums sm:text-xl">
                {formatPesos(expectedCents)}
              </span>
            </div>
            <div className="bg-surface rounded-xl p-3">
              <span className="text-ink-muted block text-xs font-semibold">Contado</span>
              <span className="font-heading text-ink text-lg font-bold tabular-nums sm:text-xl">
                {formatPesos(countedCents)}
              </span>
            </div>
            <div
              className={`rounded-xl p-3 ${
                diffCents === 0
                  ? "bg-success-bg text-success-ink"
                  : diffCents < 0
                    ? "bg-danger-bg text-danger-ink"
                    : "bg-warning-bg text-warning-ink"
              }`}
            >
              <span className="block text-xs font-semibold">
                {diffCents === 0 ? "Coincide" : diffCents < 0 ? "Faltante" : "Sobrante"}
              </span>
              <span className="font-heading text-lg font-bold tabular-nums sm:text-xl">
                {diffCents === 0
                  ? "$0.00"
                  : `${diffCents > 0 ? "+" : "−"}${formatPesos(Math.abs(diffCents))}`}
              </span>
            </div>
          </div>

          {hasDiff && (
            <div>
              <label htmlFor="difference-note" className="text-ink block text-sm font-bold">
                Explica la diferencia (obligatorio)
              </label>
              <textarea
                id="difference-note"
                name="differenceNote"
                rows={2}
                required
                maxLength={500}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ej. Se dio cambio de más a un pasajero o sobró moneda"
                className="border-line-strong text-ink mt-1.5 w-full rounded-xl border bg-white px-3 py-2 text-sm"
              />
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={pending || missingNote}
              className="bg-brand hover:bg-brand-hover inline-flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl px-5 text-base font-bold text-white disabled:opacity-50"
            >
              <Lock className="size-4" aria-hidden="true" />
              {pending ? "Cerrando turno…" : "Cerrar turno de caja"}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="border-line-strong text-ink hover:bg-surface inline-flex min-h-12 cursor-pointer items-center gap-2 rounded-xl border bg-white px-4 text-sm font-bold"
            >
              <Printer className="size-4" aria-hidden="true" />
              Imprimir
            </button>
          </div>

          <p className="text-ink-muted text-xs">
            Al cerrar, el corte queda guardado con tu conteo y en la bitácora; ya no se pueden
            registrar cobros en efectivo en este turno.
          </p>
        </form>
      )}

      {state.status !== "idle" && (
        <div
          role={state.status === "error" ? "alert" : "status"}
          className={`flex items-start gap-2.5 rounded-2xl border-2 p-4 text-sm font-bold ${
            state.status === "error"
              ? "bg-danger-bg text-danger-ink border-[#a32020]"
              : "bg-success-bg text-success-ink border-[#1e6b3a]"
          }`}
        >
          {state.status === "success" && (
            <CheckCircle2 className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          )}
          <p>{state.message}</p>
        </div>
      )}
    </div>
  );
}
