"use client";

import { AlertTriangle, CheckCircle2, Lock, Printer } from "lucide-react";
import { useActionState, useState } from "react";

import { CASH_COUNTED_INPUT_PROPS, LONG_REASON_INPUT_PROPS } from "@/domain/shared/input-limits";

import { closeCashShiftAction, type CloseShiftState } from "./actions";

const currency = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
const formatPesos = (cents: number) => currency.format(cents / 100);

export function CloseShiftButton({ hasOpenShift }: { hasOpenShift: boolean }) {
  const [state, formAction, pending] = useActionState<CloseShiftState, FormData>(
    closeCashShiftAction,
    { status: "idle" },
  );
  const [countedInput, setCountedInput] = useState("");
  const [note, setNote] = useState("");

  const needsNote = state.status === "needs_note";
  const missingCount = countedInput.trim().length === 0;
  const missingNote = needsNote && note.trim().length === 0;

  return (
    <div className="space-y-4">
      {hasOpenShift && (
        <form
          action={formAction}
          onSubmit={(event) => {
            if (missingCount || missingNote) {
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
            <p className="text-ink-muted mt-0.5 text-xs">
              Arqueo ciego: cuenta el efectivo físico e ingresa el total antes de conocer el
              esperado.
            </p>
            <input
              id="counted-cash"
              name="countedCash"
              {...CASH_COUNTED_INPUT_PROPS}
              required
              placeholder="0.00"
              value={countedInput}
              onChange={(e) => setCountedInput(e.target.value)}
              className="border-line-strong text-ink focus:border-brand focus:ring-brand/20 mt-1.5 min-h-12 w-full rounded-xl border bg-white px-3.5 text-lg font-bold tabular-nums outline-none focus:ring-3"
            />
          </div>

          {needsNote && (
            <div className="space-y-3 rounded-2xl border border-amber-300 bg-amber-50/70 p-4">
              <div className="flex items-start gap-2.5 text-sm font-semibold text-amber-950">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <p>{state.message}</p>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div className="border-line rounded-xl border bg-white p-3">
                  <span className="text-ink-muted block text-xs font-semibold">Esperado</span>
                  <span className="font-heading text-ink text-lg font-bold tabular-nums sm:text-xl">
                    {formatPesos(state.expectedCents)}
                  </span>
                </div>
                <div className="border-line rounded-xl border bg-white p-3">
                  <span className="text-ink-muted block text-xs font-semibold">Contado</span>
                  <span className="font-heading text-ink text-lg font-bold tabular-nums sm:text-xl">
                    {formatPesos(state.countedCashCents)}
                  </span>
                </div>
                <div
                  className={`rounded-xl p-3 ${
                    state.differenceCents < 0
                      ? "bg-danger-bg text-danger-ink"
                      : "bg-success-bg text-success-ink"
                  }`}
                >
                  <span className="block text-xs font-semibold">
                    {state.differenceCents < 0 ? "Faltante" : "Sobrante"}
                  </span>
                  <span className="font-heading text-lg font-bold tabular-nums sm:text-xl">
                    {`${state.differenceCents > 0 ? "+" : "−"}${formatPesos(Math.abs(state.differenceCents))}`}
                  </span>
                </div>
              </div>

              <div>
                <label htmlFor="difference-note" className="text-ink block text-sm font-bold">
                  Explica la diferencia (obligatorio)
                </label>
                <textarea
                  id="difference-note"
                  name="differenceNote"
                  rows={2}
                  required
                  {...LONG_REASON_INPUT_PROPS}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Ej. Se dio cambio de más a un pasajero o sobró moneda"
                  className="border-line-strong text-ink focus:border-brand focus:ring-brand/20 mt-1.5 w-full rounded-xl border bg-white px-3 py-2 text-sm outline-none focus:ring-3"
                />
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={pending || missingCount || missingNote}
              className="pressable bg-brand hover:bg-brand-hover inline-flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl px-5 text-base font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Lock className="size-4" aria-hidden="true" />
              {pending ? "Cerrando turno…" : "Cerrar turno de caja"}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="pressable border-line-strong text-ink hover:bg-surface inline-flex min-h-12 cursor-pointer items-center gap-2 rounded-xl border bg-white px-4 text-sm font-bold"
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

      {state.status === "success" && (
        <div
          role="status"
          className="bg-success-bg text-success-ink flex items-start gap-2.5 rounded-2xl border-2 border-[#1e6b3a] p-4 text-sm font-bold"
        >
          <CheckCircle2 className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          <p>{state.message}</p>
        </div>
      )}

      {state.status === "error" && (
        <div
          role="alert"
          className="bg-danger-bg text-danger-ink flex items-start gap-2.5 rounded-2xl border-2 border-[#a32020] p-4 text-sm font-bold"
        >
          <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          <p>{state.message}</p>
        </div>
      )}
    </div>
  );
}
