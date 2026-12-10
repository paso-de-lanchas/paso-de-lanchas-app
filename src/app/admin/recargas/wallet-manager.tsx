"use client";

import {
  ArrowRight,
  CheckCircle2,
  Printer,
  RotateCcw,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import Link from "next/link";
import { useActionState, useCallback, useState, useTransition } from "react";

import { QrCameraScanner, QrCameraToggleButton } from "@/components/qr/qr-camera-scanner";

import {
  CASH_RECEIVED_INPUT_PROPS,
  CONTACT_SEARCH_INPUT_PROPS,
  SHORT_REASON_INPUT_PROPS,
  WALLET_ADJUSTMENT_INPUT_PROPS,
} from "@/domain/shared/input-limits";
import { initialsOf } from "@/domain/shared/mask-contact";

import {
  type PassengerSearchActionState,
  type PassengerSearchResult,
  type WalletActionState,
  adjustBalanceAction,
  searchPassengerAction,
  topUpCashAction,
} from "./actions";

export interface RecentTopUpItem {
  id: string;
  passengerName: string;
  amountCents: number;
  createdAt: string;
}

interface WalletManagerProps {
  minCents: number;
  maxCents: number;
  recentTopUps: RecentTopUpItem[];
}

const currency = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
const formatPesos = (cents: number) => currency.format(cents / 100);

const timeFormat = new Intl.DateTimeFormat("es-MX", {
  timeZone: "America/Mexico_City",
  hour: "2-digit",
  minute: "2-digit",
});

const QUICK_TOPUP_PESOS = [1, 5, 10, 20, 50, 100, 200];
const QUICK_RECEIVED = [
  { label: "Exacto", value: "EXACT" as const },
  { label: "$100", value: 100 },
  { label: "$200", value: 200 },
  { label: "$500", value: 500 },
];

type AdjustmentMode = "REFUND" | "CREDIT" | "DEBIT";

export function WalletManager({ minCents, maxCents, recentTopUps }: WalletManagerProps) {
  const [searchState, searchFormAction, searchPending] = useActionState<
    PassengerSearchActionState,
    FormData
  >(searchPassengerAction, { status: "idle" });
  const [cameraOn, setCameraOn] = useState(false);
  const [scanTransitionPending, startScanTransition] = useTransition();

  // Al leer un QR con la cámara, se busca directamente con la acción existente sin guardar
  // ni mostrar el contenido del QR en pantalla.
  const handleQrScan = useCallback(
    (text: string) => {
      const formData = new FormData();
      formData.set("contact", text);
      startScanTransition(() => {
        searchFormAction(formData);
      });
    },
    [searchFormAction],
  );

  const isSearching = searchPending || scanTransitionPending;

  return (
    <div className="grid items-start gap-6 lg:grid-cols-12">
      <div className="flex flex-col gap-5 lg:col-span-7">
        {/* Paso 1: Buscar al pasajero */}
        <section className="border-line flex flex-col gap-4 rounded-2xl border bg-white p-5 shadow-xs print:hidden">
          <h2 className="font-heading text-ink text-xl font-bold">1. Buscar al pasajero</h2>
          <form action={searchFormAction} className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="flex flex-1 flex-col gap-1.5">
              <label htmlFor="passenger-contact" className="text-ink text-sm font-bold">
                Correo o celular del pasajero (o escanea su QR)
              </label>
              <input
                id="passenger-contact"
                name="contact"
                {...CONTACT_SEARCH_INPUT_PROPS}
                autoComplete="off"
                required
                placeholder="Ej. pasajero@correo.com, 2291234567 o código QR"
                className="border-line-strong text-ink focus:border-brand focus:ring-brand/20 min-h-12 w-full rounded-xl border bg-white px-3.5 text-sm outline-none focus:ring-3"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={isSearching}
                className="bg-brand hover:bg-brand-hover inline-flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl px-5 text-sm font-bold text-white disabled:opacity-60 sm:flex-none"
              >
                <Search className="size-4" aria-hidden="true" />
                {isSearching ? "Buscando…" : "Buscar pasajero"}
              </button>
              <QrCameraToggleButton
                open={cameraOn}
                disabled={isSearching}
                openLabel="Escanear QR"
                closeLabel="Cerrar cámara"
                onToggle={() => setCameraOn((on) => !on)}
                className="border-line-strong text-ink hover:bg-surface inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border bg-white px-4 text-sm font-bold disabled:opacity-50"
              />
            </div>
          </form>

          <QrCameraScanner
            open={cameraOn}
            onOpenChange={setCameraOn}
            hideTrigger
            autoCloseOnScan
            onScan={handleQrScan}
            errorMessage="No se pudo abrir la cámara. Revisa el permiso o busca por correo, celular o lector USB."
          />

          {searchState.status === "error" && searchState.message && (
            <p
              role="alert"
              className="bg-danger-bg text-danger-ink rounded-xl p-3 text-sm font-bold"
            >
              {searchState.message}
            </p>
          )}
        </section>

        {/* Paso 2: Recarga en efectivo (solo cuando hay pasajero seleccionado) */}
        {searchState.passenger ? (
          <PassengerTopUpFlow
            key={searchState.passenger.id}
            passenger={searchState.passenger}
            minCents={minCents}
            maxCents={maxCents}
          />
        ) : (
          <section className="border-line rounded-2xl border border-dashed bg-white/70 p-6 text-center print:hidden">
            <p className="text-ink-muted text-sm">
              Busca primero a un pasajero para ver su saldo actual y registrar una recarga en
              efectivo.
            </p>
          </section>
        )}
      </div>

      {/* Columna lateral: Reembolso/ajuste + últimas recargas del turno */}
      <aside className="flex flex-col gap-5 lg:col-span-5 print:hidden">
        <AdjustmentCard
          key={searchState.passenger?.id ?? "no-passenger"}
          passenger={searchState.passenger ?? null}
        />

        <section className="border-line flex flex-col gap-3 rounded-2xl border bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-heading text-ink text-lg font-bold">
              Últimas recargas de tu turno
            </h2>
            <span className="bg-surface text-ink-muted rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums">
              {recentTopUps.length}
            </span>
          </div>

          {recentTopUps.length === 0 ? (
            <p className="text-ink-muted text-sm">
              Aún no has registrado recargas en efectivo en este turno.
            </p>
          ) : (
            <ul className="divide-line divide-y text-sm">
              {recentTopUps.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
                >
                  <span className="text-ink min-w-0 truncate">
                    <span className="text-ink-muted mr-2 tabular-nums">
                      {timeFormat.format(new Date(item.createdAt))}
                    </span>
                    <strong className="font-semibold">{item.passengerName}</strong>
                  </span>
                  <span className="text-ink shrink-0 font-bold tabular-nums">
                    {formatPesos(item.amountCents)}
                  </span>
                </li>
              ))}
            </ul>
          )}

          <Link
            href="/admin/caja"
            className="text-brand-accent hover:text-brand inline-flex items-center gap-1 pt-1 text-sm font-bold hover:underline"
          >
            Ver corte de caja
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </section>
      </aside>
    </div>
  );
}

function PassengerTopUpFlow({
  passenger,
  minCents,
  maxCents,
}: {
  passenger: PassengerSearchResult;
  minCents: number;
  maxCents: number;
}) {
  const [balanceCents, setBalanceCents] = useState(passenger.balanceCents);
  const [amountInput, setAmountInput] = useState("50");
  const [receivedMode, setReceivedMode] = useState<"EXACT" | "PRESET" | "CUSTOM">("EXACT");
  const [receivedPreset, setReceivedPreset] = useState<number>(100);
  const [customReceived, setCustomReceived] = useState<string>("");
  const [dismissedTxnId, setDismissedTxnId] = useState<string | null>(null);

  const topUpActionWithBalance = async (previous: WalletActionState, formData: FormData) => {
    const state = await topUpCashAction(previous, formData);
    if (state.balanceAfterCents !== undefined) {
      setBalanceCents(state.balanceAfterCents);
    }
    return state;
  };

  const [topUpState, topUpFormAction, topUpPending] = useActionState<WalletActionState, FormData>(
    topUpActionWithBalance,
    { status: "idle" },
  );

  const parsedAmount = Number.parseFloat(amountInput);
  const amountCents =
    Number.isFinite(parsedAmount) && parsedAmount > 0 ? Math.round(parsedAmount * 100) : 0;

  const receivedCents =
    receivedMode === "EXACT"
      ? amountCents
      : receivedMode === "PRESET"
        ? receivedPreset * 100
        : (() => {
            const parsed = Number.parseFloat(customReceived);
            return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed * 100) : 0;
          })();

  const changeCents = Math.max(0, receivedCents - amountCents);
  const notEnoughCash = amountCents > 0 && receivedCents < amountCents;
  const outOfRange = amountCents > 0 && (amountCents < minCents || amountCents > maxCents);
  const showingSuccess =
    topUpState.status === "success" &&
    topUpState.transactionId !== undefined &&
    topUpState.transactionId !== dismissedTxnId;

  const minPesos = (minCents / 100).toFixed(2);
  const maxPesos = (maxCents / 100).toFixed(2);
  const quickAmounts = QUICK_TOPUP_PESOS.filter((v) => v * 100 >= minCents && v * 100 <= maxCents);

  return (
    <section className="border-line flex flex-col gap-5 rounded-2xl border bg-white p-5 shadow-xs">
      {/* Tarjeta del pasajero encontrado */}
      <div className="bg-surface flex flex-wrap items-center gap-4 rounded-2xl p-4">
        <div
          aria-hidden="true"
          className="bg-brand flex size-12 shrink-0 items-center justify-center rounded-full text-base font-bold text-white"
        >
          {initialsOf(passenger.fullName)}
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="font-heading text-ink text-lg font-bold">{passenger.fullName}</h3>
          <p className="text-ink-muted text-xs">
            {passenger.phoneMasked ? `Celular ${passenger.phoneMasked} · ` : ""}
            {passenger.categoryLabel}
          </p>
        </div>
        <div className="text-right">
          <span className="text-ink-muted block text-xs font-semibold">Saldo actual</span>
          <span className="font-heading text-ink text-2xl font-bold tabular-nums">
            {formatPesos(balanceCents)}
          </span>
        </div>
      </div>

      {showingSuccess && topUpState.status === "success" ? (
        <div
          role="status"
          className="bg-success-bg text-success-ink space-y-4 rounded-2xl border-2 border-[#1e6b3a] p-5 print:border-0 print:bg-white print:p-0 print:text-black"
        >
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="size-6 shrink-0" aria-hidden="true" />
            <h2 className="font-heading text-2xl font-bold">Recarga registrada</h2>
          </div>

          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-xs opacity-80">Recargado</dt>
              <dd className="font-bold tabular-nums">
                {formatPesos(topUpState.amountCents ?? amountCents)}
              </dd>
            </div>
            <div>
              <dt className="text-xs opacity-80">Cambio entregado</dt>
              <dd className="font-bold tabular-nums">{formatPesos(changeCents)}</dd>
            </div>
            <div>
              <dt className="text-xs opacity-80">Nuevo saldo</dt>
              <dd className="font-bold tabular-nums">
                {formatPesos(topUpState.balanceAfterCents ?? balanceCents)}
              </dd>
            </div>
            <div>
              <dt className="text-xs opacity-80">Folio</dt>
              <dd className="font-mono font-bold">
                REC-{topUpState.transactionId!.slice(0, 8).toUpperCase()}
              </dd>
            </div>
          </dl>

          <p className="text-xs">
            El pasajero recibe una notificación con su comprobante. El monto se suma a tu corte de
            caja.
          </p>

          <div className="flex flex-wrap gap-2 print:hidden">
            <button
              type="button"
              onClick={() => window.print()}
              className="border-line-strong text-ink hover:bg-surface inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border bg-white px-4 text-sm font-bold"
            >
              <Printer className="size-4" aria-hidden="true" />
              Imprimir comprobante
            </button>
            <Link
              href={`/movimientos/${topUpState.transactionId}`}
              className="border-line-strong text-ink hover:bg-surface inline-flex min-h-11 items-center rounded-xl border bg-white px-4 text-sm font-bold"
            >
              Ver comprobante
            </Link>
            <button
              type="button"
              onClick={() => {
                setDismissedTxnId(topUpState.transactionId!);
                setAmountInput("50");
                setReceivedMode("EXACT");
                setCustomReceived("");
              }}
              className="bg-brand hover:bg-brand-hover inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-4 text-sm font-bold text-white"
            >
              <RotateCcw className="size-4" aria-hidden="true" />
              Nueva recarga
            </button>
          </div>
        </div>
      ) : (
        <form action={topUpFormAction} className="flex flex-col gap-4 print:hidden">
          <input type="hidden" name="passengerId" value={passenger.id} />
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-heading text-ink text-xl font-bold">
              2. Monto y efectivo recibido
            </h2>
            <span className="text-ink-muted text-xs">
              Límites: {formatPesos(minCents)} a {formatPesos(maxCents)}
            </span>
          </div>

          {topUpState.status === "error" && topUpState.message && (
            <p
              role="alert"
              className="bg-danger-bg text-danger-ink rounded-xl p-3 text-sm font-bold"
            >
              {topUpState.message}
            </p>
          )}

          {/* Montos rápidos + campo libre */}
          <div className="space-y-2">
            <span className="text-ink block text-sm font-bold">Monto a recargar</span>
            <div role="group" aria-label="Montos rápidos" className="flex flex-wrap gap-2">
              {quickAmounts.map((val) => {
                const selected = amountCents === val * 100;
                return (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setAmountInput(String(val))}
                    className={`min-h-11 cursor-pointer rounded-xl px-4 text-sm font-bold tabular-nums transition-colors ${
                      selected
                        ? "bg-brand border-brand border-2 text-white"
                        : "border-line-strong text-ink hover:bg-surface border bg-white"
                    }`}
                  >
                    ${val}
                  </button>
                );
              })}
            </div>
            <div className="pt-1">
              <label htmlFor="cash-top-up-amount" className="text-ink block text-xs font-bold">
                Monto en pesos (MXN)
              </label>
              <input
                id="cash-top-up-amount"
                name="amount"
                type="number"
                min={minPesos}
                max={maxPesos}
                step="0.01"
                required
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="border-line-strong text-ink focus:border-brand focus:ring-brand/20 mt-1 min-h-11 w-full max-w-xs rounded-xl border bg-white px-3.5 text-base font-bold tabular-nums outline-none focus:ring-3"
              />
            </div>
          </div>

          {/* Efectivo recibido */}
          <div className="space-y-2">
            <span className="text-ink block text-sm font-bold">
              Efectivo que entregó el pasajero
            </span>
            <div role="group" aria-label="Efectivo recibido" className="flex flex-wrap gap-2">
              {QUICK_RECEIVED.map((opt) => {
                const selected =
                  opt.value === "EXACT"
                    ? receivedMode === "EXACT"
                    : receivedMode === "PRESET" && receivedPreset === opt.value;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => {
                      if (opt.value === "EXACT") {
                        setReceivedMode("EXACT");
                      } else {
                        setReceivedMode("PRESET");
                        setReceivedPreset(opt.value);
                      }
                    }}
                    className={`min-h-11 cursor-pointer rounded-xl px-4 text-sm font-bold transition-colors ${
                      selected
                        ? "bg-brand border-brand border-2 text-white"
                        : "border-line-strong text-ink hover:bg-surface border bg-white"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
              <input
                {...CASH_RECEIVED_INPUT_PROPS}
                aria-label="Otro efectivo recibido"
                placeholder="Otro $"
                value={customReceived}
                onFocus={() => setReceivedMode("CUSTOM")}
                onChange={(e) => {
                  setReceivedMode("CUSTOM");
                  setCustomReceived(e.target.value);
                }}
                className={`border-line-strong text-ink min-h-11 w-28 rounded-xl border bg-white px-3 text-sm font-bold tabular-nums outline-none ${
                  receivedMode === "CUSTOM" ? "border-brand ring-brand/20 ring-2" : ""
                }`}
              />
            </div>
          </div>

          {/* Resumen Recarga / Recibido / Cambio */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="bg-surface rounded-xl p-3">
              <span className="text-ink-muted block text-xs font-semibold">Recarga</span>
              <span className="font-heading text-ink text-xl font-bold tabular-nums">
                {formatPesos(amountCents)}
              </span>
            </div>
            <div className="bg-surface rounded-xl p-3">
              <span className="text-ink-muted block text-xs font-semibold">Recibido</span>
              <span className="font-heading text-ink text-xl font-bold tabular-nums">
                {formatPesos(receivedCents)}
              </span>
            </div>
            <div
              className={`rounded-xl p-3 ${
                notEnoughCash ? "bg-danger-bg text-danger-ink" : "bg-success-bg text-success-ink"
              }`}
            >
              <span className="block text-xs font-semibold">Cambio a entregar</span>
              <span className="font-heading text-xl font-bold tabular-nums">
                {formatPesos(changeCents)}
              </span>
            </div>
          </div>

          {notEnoughCash && (
            <p role="alert" className="text-danger-ink text-sm font-bold">
              El efectivo recibido es menor que el monto a recargar.
            </p>
          )}

          {outOfRange && (
            <p role="alert" className="text-danger-ink text-sm font-bold">
              El monto debe estar entre {formatPesos(minCents)} y {formatPesos(maxCents)}.
            </p>
          )}

          <button
            type="submit"
            disabled={topUpPending || amountCents === 0 || notEnoughCash || outOfRange}
            className="pressable bg-brand-accent hover:bg-brand min-h-13 cursor-pointer rounded-xl px-5 text-base font-bold text-white disabled:cursor-not-allowed disabled:opacity-45"
          >
            {topUpPending
              ? "Procesando…"
              : `Registrar recarga${amountCents > 0 ? ` de ${formatPesos(amountCents)}` : ""}`}
          </button>
        </form>
      )}
    </section>
  );
}

function AdjustmentCard({ passenger }: { passenger: PassengerSearchResult | null }) {
  const [mode, setMode] = useState<AdjustmentMode>("REFUND");
  const [reason, setReason] = useState("");
  const [adjustState, adjustFormAction, adjustPending] = useActionState<
    WalletActionState,
    FormData
  >(adjustBalanceAction, { status: "idle" });

  const typeValue = mode === "REFUND" ? "REFUND" : "ADJUSTMENT";
  const directionValue = mode === "DEBIT" ? "DEBIT" : "CREDIT";

  const modes: Array<{ id: AdjustmentMode; label: string }> = [
    { id: "REFUND", label: "Reembolso" },
    { id: "CREDIT", label: "Ajuste a favor" },
    { id: "DEBIT", label: "Ajuste en contra" },
  ];

  return (
    <section className="border-line flex flex-col gap-3 rounded-2xl border bg-white p-5 shadow-xs">
      <div className="flex items-center gap-2">
        <SlidersHorizontal className="text-brand size-5" aria-hidden="true" />
        <h2 className="font-heading text-ink text-lg font-bold">Reembolso o ajuste de saldo</h2>
      </div>
      <p className="text-ink-muted text-xs">
        Para corregir un error o devolver un cobro. Queda en la bitácora con tu usuario y el motivo.
      </p>

      {!passenger ? (
        <p className="bg-surface text-ink-muted rounded-xl p-3 text-xs">
          Busca primero a un pasajero para habilitar reembolsos o ajustes sobre su cuenta.
        </p>
      ) : (
        <form action={adjustFormAction} className="space-y-3">
          <input type="hidden" name="passengerId" value={passenger.id} />
          <input type="hidden" name="type" value={typeValue} />
          <input type="hidden" name="direction" value={directionValue} />

          <div role="group" aria-label="Tipo de ajuste" className="flex flex-wrap gap-1.5">
            {modes.map((m) => {
              const active = mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setMode(m.id)}
                  className={`min-h-10 cursor-pointer rounded-xl px-3 text-xs font-bold transition-colors ${
                    active
                      ? "bg-brand text-white"
                      : "border-line-strong text-ink hover:bg-surface border bg-white"
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>

          <div>
            <label htmlFor="adjustment-amount" className="text-ink block text-xs font-bold">
              Monto en pesos
            </label>
            <input
              id="adjustment-amount"
              name="amount"
              {...WALLET_ADJUSTMENT_INPUT_PROPS}
              required
              placeholder="Ej. 7.00"
              className="border-line-strong text-ink mt-1 min-h-11 w-full rounded-xl border bg-white px-3 text-sm tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="adjustment-reason" className="text-ink block text-xs font-bold">
              Motivo (obligatorio)
            </label>
            <textarea
              id="adjustment-reason"
              name="reason"
              required
              {...SHORT_REASON_INPUT_PROPS}
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Ej. Se cobró dos veces por error del lector"
              className="border-line-strong text-ink mt-1 w-full rounded-xl border bg-white px-3 py-2 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={adjustPending || reason.trim().length === 0}
            className="bg-brand hover:bg-brand-hover min-h-11 w-full cursor-pointer rounded-xl px-4 text-sm font-bold text-white disabled:opacity-45"
          >
            {adjustPending
              ? "Aplicando…"
              : `Aplicar ${modes.find((m) => m.id === mode)?.label.toLowerCase()}`}
          </button>

          {adjustState.message && (
            <p
              role={adjustState.status === "success" ? "status" : "alert"}
              className={`rounded-xl p-3 text-xs font-bold ${
                adjustState.status === "success"
                  ? "bg-success-bg text-success-ink"
                  : "bg-danger-bg text-danger-ink"
              }`}
            >
              {adjustState.message}
              {adjustState.status === "success" && adjustState.transactionId && (
                <>
                  {" "}
                  <Link className="underline" href={`/movimientos/${adjustState.transactionId}`}>
                    Ver comprobante
                  </Link>
                </>
              )}
            </p>
          )}
        </form>
      )}
    </section>
  );
}
