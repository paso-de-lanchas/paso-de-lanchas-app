"use client";

import { ArrowRight, CheckCircle2 } from "lucide-react";
import { useActionState, useState } from "react";

import { FARE_AMOUNT_INPUT_PROPS } from "@/domain/shared/input-limits";

import { setFareAction, type FareActionState } from "./actions";

export interface FareOptionView {
  key: string;
  label: string;
  vesselKind: "BOAT" | "FERRY";
  category: "GENERAL" | "STUDENT" | "INAPAM" | "PEDESTRIAN" | "VEHICLE";
  vehicleTypeId: number | null;
  currentAmountDecimal: string | null;
  currentAmountFormatted: string;
}

const INITIAL_STATE: FareActionState = { status: "idle", message: null };
const currency = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });

export function FareChangePanel({ options }: { options: FareOptionView[] }) {
  const [state, formAction, isPending] = useActionState(setFareAction, INITIAL_STATE);
  const [selectedKey, setSelectedKey] = useState(options[0]?.key ?? "");
  const [amountInput, setAmountInput] = useState(options[0]?.currentAmountDecimal ?? "");
  const [effectiveMode, setEffectiveMode] = useState<"now" | "scheduled">("now");
  const [validFromInput, setValidFromInput] = useState("");
  const [confirming, setConfirming] = useState(false);

  const selected = options.find((o) => o.key === selectedKey) ?? options[0];
  const parsedAmount = Number.parseFloat(amountInput);
  const isAmountValid = Number.isFinite(parsedAmount) && parsedAmount >= 0;
  const formattedNew = isAmountValid ? currency.format(parsedAmount) : "—";
  const canReview =
    Boolean(selected) &&
    isAmountValid &&
    amountInput.trim().length > 0 &&
    (effectiveMode === "now" || validFromInput.trim().length > 0);

  function handleSelectChange(nextKey: string) {
    setSelectedKey(nextKey);
    const next = options.find((o) => o.key === nextKey);
    setAmountInput(next?.currentAmountDecimal ?? "");
    setConfirming(false);
  }

  return (
    <section
      aria-label="Cambiar o programar tarifa"
      className="border-line flex flex-col gap-4 rounded-2xl border bg-white p-5 shadow-xs"
    >
      <div>
        <h2 className="font-heading text-ink text-xl font-bold">Cambiar o programar tarifa</h2>
        <p className="text-ink-muted mt-0.5 text-xs">
          Revisa el antes y después antes de confirmar. Cada cambio queda en el historial y la
          bitácora.
        </p>
      </div>

      {state.status === "error" && state.message && (
        <p
          role="alert"
          className="bg-danger-bg text-danger-ink rounded-xl border border-red-300 px-3.5 py-2.5 text-sm font-semibold"
        >
          {state.message}
        </p>
      )}
      {state.status === "success" && state.message && (
        <div
          role="status"
          className="bg-success-bg text-success-ink flex items-start gap-2 rounded-xl border border-emerald-300 px-3.5 py-2.5 text-sm font-semibold"
        >
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>{state.message}</p>
        </div>
      )}

      {selected && (
        <form
          action={formAction}
          onSubmit={() => {
            setConfirming(false);
          }}
          className="space-y-4"
        >
          <input type="hidden" name="vesselKind" value={selected.vesselKind} />
          <input type="hidden" name="category" value={selected.category} />
          {selected.vehicleTypeId !== null && (
            <input type="hidden" name="vehicleTypeId" value={selected.vehicleTypeId} />
          )}
          <input type="hidden" name="effectiveMode" value={effectiveMode} />

          <div>
            <label htmlFor="fare-selector" className="text-ink mb-1 block text-xs font-bold">
              Tarifa a modificar
            </label>
            <select
              id="fare-selector"
              value={selected.key}
              onChange={(e) => handleSelectChange(e.target.value)}
              className="border-line-strong text-ink focus:border-brand min-h-11 w-full rounded-xl border bg-white px-3 text-sm font-semibold outline-none"
            >
              {options.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label} (actual: {opt.currentAmountFormatted})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="fare-amount" className="text-ink mb-1 block text-xs font-bold">
              Nuevo monto (MXN)
            </label>
            <input
              id="fare-amount"
              name="amount"
              {...FARE_AMOUNT_INPUT_PROPS}
              required
              value={amountInput}
              onChange={(e) => {
                setAmountInput(e.target.value);
                setConfirming(false);
              }}
              placeholder="0.00"
              className="border-line-strong text-ink focus:border-brand focus:ring-brand/20 min-h-11 w-full rounded-xl border bg-white px-3.5 text-base font-bold tabular-nums outline-none focus:ring-3"
            />
          </div>

          <fieldset className="space-y-2">
            <legend className="text-ink text-xs font-bold">Inicio de vigencia</legend>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={effectiveMode === "now"}
                onClick={() => {
                  setEffectiveMode("now");
                  setConfirming(false);
                }}
                className={`pressable min-h-10 cursor-pointer rounded-xl border px-3 text-xs font-bold ${
                  effectiveMode === "now"
                    ? "border-brand bg-brand text-white"
                    : "border-line-strong text-ink hover:bg-surface bg-white"
                }`}
              >
                De inmediato
              </button>
              <button
                type="button"
                aria-pressed={effectiveMode === "scheduled"}
                onClick={() => {
                  setEffectiveMode("scheduled");
                  setConfirming(false);
                }}
                className={`pressable min-h-10 cursor-pointer rounded-xl border px-3 text-xs font-bold ${
                  effectiveMode === "scheduled"
                    ? "border-brand bg-brand text-white"
                    : "border-line-strong text-ink hover:bg-surface bg-white"
                }`}
              >
                Programar fecha
              </button>
            </div>

            {effectiveMode === "scheduled" && (
              <div>
                <label htmlFor="fare-valid-from" className="text-ink-muted mb-1 block text-xs">
                  Vigente desde (hora de México)
                </label>
                <input
                  id="fare-valid-from"
                  name="validFrom"
                  type="datetime-local"
                  min="2026-01-01T00:00"
                  max="2099-12-31T23:59"
                  required
                  value={validFromInput}
                  onChange={(e) => {
                    setValidFromInput(e.target.value);
                    setConfirming(false);
                  }}
                  className="border-line-strong text-ink focus:border-brand min-h-11 w-full rounded-xl border bg-white px-3 text-sm outline-none"
                />
              </div>
            )}
          </fieldset>

          {!confirming ? (
            <button
              type="button"
              disabled={!canReview || isPending}
              onClick={() => setConfirming(true)}
              className="pressable bg-brand hover:bg-brand-hover min-h-11 w-full cursor-pointer rounded-xl px-4 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              Revisar cambio
            </button>
          ) : (
            <div className="border-brand/30 bg-surface space-y-3 rounded-2xl border-2 p-4">
              <p className="text-brand text-xs font-bold tracking-wide uppercase">
                Confirma el cambio de tarifa
              </p>
              <p className="text-ink text-sm font-bold">{selected.label}</p>
              <div className="flex items-center justify-between gap-2 rounded-xl bg-white p-3">
                <div>
                  <span className="text-ink-muted block text-[11px] font-semibold">Antes</span>
                  <span className="font-heading text-ink text-lg font-bold tabular-nums">
                    {selected.currentAmountFormatted}
                  </span>
                </div>
                <ArrowRight className="text-brand-accent size-5 shrink-0" aria-hidden="true" />
                <div className="text-right">
                  <span className="text-ink-muted block text-[11px] font-semibold">Después</span>
                  <span className="font-heading text-brand text-lg font-bold tabular-nums">
                    {formattedNew}
                  </span>
                </div>
              </div>
              <p className="text-ink-muted text-xs">
                Vigencia:{" "}
                <strong className="text-ink">
                  {effectiveMode === "now"
                    ? "Inmediata (cierra la tarifa anterior)"
                    : validFromInput.replace("T", " ")}
                </strong>
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setConfirming(false)}
                  className="border-line-strong text-ink min-h-10 cursor-pointer rounded-xl border bg-white px-3 text-xs font-bold hover:bg-white/80"
                >
                  Editar
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="pressable bg-brand hover:bg-brand-hover min-h-10 cursor-pointer rounded-xl px-3 text-xs font-bold text-white disabled:opacity-60"
                >
                  {isPending ? "Guardando…" : "Confirmar y guardar"}
                </button>
              </div>
            </div>
          )}
        </form>
      )}
    </section>
  );
}
