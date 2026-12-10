"use client";

import { CircleAlert, CreditCard, LoaderCircle } from "lucide-react";
import { useActionState, useState } from "react";

import {
  startOnlineTopUpAction,
  type OnlineTopUpActionState,
} from "@/app/pasajero/saldo/recargar/actions";
import { inputClass } from "@/components/form-fields";

/**
 * Límites ya convertidos a valores planos en el servidor: a un componente de cliente solo se le
 * pueden pasar objetos planos (una instancia de `Money` truena con "Only plain objects…").
 */
export interface TopUpLimitsView {
  minimum: { cents: number; decimal: string; label: string };
  maximum: { cents: number; decimal: string; label: string };
}

const QUICK_AMOUNTS_PESOS = [1, 5, 10, 20, 50, 100] as const;

const currency = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });

const initialState: OnlineTopUpActionState = { status: "idle" };

function parsePesosToCents(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(trimmed)) return null;
  const [whole, fraction = ""] = trimmed.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

export function TopUpForm({
  limits,
  balanceCents,
  generalFareCents,
}: {
  limits: TopUpLimitsView;
  balanceCents: number;
  generalFareCents: number | null;
}) {
  const [state, action, pending] = useActionState(startOnlineTopUpAction, initialState);

  const quickOptions = QUICK_AMOUNTS_PESOS.filter((pesos) => {
    const cents = pesos * 100;
    return cents >= limits.minimum.cents && cents <= limits.maximum.cents;
  });

  const defaultAmount = quickOptions.includes(100)
    ? "100"
    : quickOptions[0] !== undefined
      ? String(quickOptions[0])
      : limits.minimum.decimal;

  const [amount, setAmount] = useState(defaultAmount);

  const amountCents = parsePesosToCents(amount);
  const formattedSelectedAmount =
    amountCents !== null && amountCents > 0 ? currency.format(amountCents / 100) : null;

  const tripsCovered =
    amountCents !== null && amountCents > 0 && generalFareCents !== null && generalFareCents > 0
      ? Math.floor(amountCents / generalFareCents)
      : null;

  return (
    <form action={action} className="flex flex-1 flex-col gap-4">
      {/* Saldo actual */}
      <div className="border-line flex items-center justify-between gap-3 rounded-[14px] border bg-white px-4 py-3 shadow-[0_1px_2px_rgb(15_36_51/0.04)]">
        <span className="text-ink-muted text-[15px]">Saldo actual</span>
        <span className="font-heading text-ink text-xl font-bold tabular-nums">
          {currency.format(balanceCents / 100)}
        </span>
      </div>

      {/* ¿Cuánto quieres recargar? */}
      <section aria-labelledby="topup-amount-heading" className="flex flex-col gap-2.5">
        <h2 id="topup-amount-heading" className="text-ink text-base font-bold">
          ¿Cuánto quieres recargar?
        </h2>

        {quickOptions.length > 0 && (
          <div role="group" aria-label="Montos rápidos" className="grid grid-cols-3 gap-2.5">
            {quickOptions.map((pesos) => {
              const cents = pesos * 100;
              const isSelected = amountCents === cents;
              return (
                <button
                  key={pesos}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setAmount(String(pesos))}
                  className={
                    "pressable focus-visible:ring-brand-accent/40 flex h-14 cursor-pointer touch-manipulation items-center justify-center rounded-[14px] text-[19px] font-bold tabular-nums transition-[background-color,border-color,color] duration-150 outline-none focus-visible:ring-4 " +
                    (isSelected
                      ? "border-brand bg-brand border-2 text-white shadow-[0_3px_10px_rgb(11_60_93/0.2)]"
                      : "border-line text-ink hover:border-brand/40 border bg-white")
                  }
                >
                  {currency.format(pesos)}
                </button>
              );
            })}
          </div>
        )}

        <div className="flex flex-col gap-1.5 pt-1">
          <label htmlFor="amount" className="text-ink text-sm font-bold">
            Otro monto
          </label>
          <div className="relative flex items-center">
            <span
              aria-hidden="true"
              className="text-ink-muted pointer-events-none absolute left-4 text-base font-bold"
            >
              $
            </span>
            <input
              id="amount"
              name="amount"
              type="number"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              min={limits.minimum.decimal}
              max={limits.maximum.decimal}
              step="0.01"
              inputMode="decimal"
              required
              aria-describedby="amount-limits-help"
              className={`${inputClass} pl-8 tabular-nums`}
            />
          </div>
          <p id="amount-limits-help" className="text-ink-muted text-[13px] leading-relaxed">
            Mínimo {limits.minimum.label} y máximo {limits.maximum.label} por recarga
            {tripsCovered !== null && formattedSelectedAmount
              ? ` · con ${formattedSelectedAmount} te alcanza para ${tripsCovered} ${tripsCovered === 1 ? "viaje" : "viajes"}`
              : ""}
          </p>
        </div>
      </section>

      {/* Forma de pago */}
      <section aria-labelledby="payment-method-heading" className="flex flex-col gap-2">
        <h2 id="payment-method-heading" className="text-ink text-base font-bold">
          Forma de pago
        </h2>

        <div className="border-brand-accent flex items-center gap-3 rounded-[14px] border-2 bg-white px-3.5 py-3 shadow-[0_1px_2px_rgb(15_36_51/0.04)]">
          <span
            aria-hidden="true"
            className="bg-brand/8 text-brand flex size-10 shrink-0 items-center justify-center rounded-xl"
          >
            <CreditCard className="size-5" />
          </span>
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-ink text-[15px] font-bold">Tarjeta de débito o crédito</span>
            <span className="text-ink-muted text-[13px] leading-snug">
              Pagas en Mercado Pago; nosotros nunca vemos tu tarjeta
            </span>
          </div>
        </div>

        <p className="text-ink-muted text-[13px] leading-relaxed">
          ¿Prefieres efectivo? Recarga en la taquilla de cualquier muelle mostrando tu QR.
        </p>
      </section>

      {/* Error y botón principal */}
      <div className="mt-auto flex flex-col gap-3 pt-2">
        {state.status === "error" && (
          <p
            role="alert"
            className="appear bg-danger-bg text-danger-ink flex items-start gap-2.5 rounded-xl p-3.5 text-sm leading-snug"
          >
            <CircleAlert className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            <span>{state.message}</span>
          </p>
        )}

        <button
          type="submit"
          disabled={pending}
          aria-busy={pending}
          className="pressable bg-brand-accent hover:bg-brand focus-visible:ring-brand-accent/40 flex h-[58px] w-full cursor-pointer touch-manipulation items-center justify-center gap-2.5 rounded-2xl px-5 text-[19px] font-bold text-white tabular-nums shadow-[0_4px_14px_rgb(11_94_112/0.26)] outline-none focus-visible:ring-4 disabled:cursor-not-allowed disabled:opacity-60 aria-busy:cursor-progress aria-busy:opacity-85"
        >
          {pending && <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />}
          {pending
            ? "Conectando con Mercado Pago…"
            : formattedSelectedAmount
              ? `Pagar ${formattedSelectedAmount}`
              : "Pagar con Mercado Pago"}
        </button>
      </div>
    </form>
  );
}
