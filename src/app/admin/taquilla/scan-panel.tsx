"use client";

import { AlertCircle, Camera, CameraOff, Check, CreditCard, QrCode } from "lucide-react";
import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";

import { VehicleIcon } from "@/components/vehicles/vehicle-icon";
import { DISCOUNT_IN_USE_NOTICE } from "@/domain/boarding/discount-eligibility";

import { scanQrAction, type ScanState } from "./actions";

const CAMERA_ELEMENT_ID = "qr-camera";

const currency = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
const pesos = (cents: number) => currency.format(cents / 100);

const CATEGORY_LABELS: Record<string, string> = {
  GENERAL: "General",
  STUDENT: "Estudiante",
  INAPAM: "INAPAM",
  PEDESTRIAN: "Peatón",
  VEHICLE: "Vehículo",
};

/** Lector de cámara: se carga solo cuando el admin lo abre (html5-qrcode pesa bastante). */
type CameraScanner = { stop(): Promise<void>; clear(): void };

import type { VesselKind } from "@/domain/fares/fare";

export function ScanPanel({
  vesselKind,
  isFerry,
  disabled,
}: {
  vesselKind: VesselKind;
  isFerry: boolean;
  disabled: boolean;
}) {
  const [state, formAction, pending] = useActionState<ScanState, FormData>(scanQrAction, {
    status: "idle",
  });
  const formRef = useRef<HTMLFormElement>(null);
  const qrInputRef = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<"PEDESTRIAN" | "VEHICLE">("PEDESTRIAN");
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const scannerRef = useRef<CameraScanner | null>(null);

  // Después de cada escaneo, el campo queda vacío y con el foco inmediato para el lector USB.
  useEffect(() => {
    if (pending) return;
    if (state.status !== "error" || state.code !== "VEHICLE_CHOICE_REQUIRED") {
      if (qrInputRef.current) qrInputRef.current.value = "";
    }
    qrInputRef.current?.focus();
  }, [state, pending]);

  useEffect(() => {
    if (!cameraOn) return;
    let cancelled = false;
    let lastText = "";

    (async () => {
      try {
        const { Html5Qrcode } = await import("html5-qrcode");
        if (cancelled) return;
        const scanner = new Html5Qrcode(CAMERA_ELEMENT_ID);
        scannerRef.current = scanner;
        await scanner.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 240, height: 240 } },
          (text) => {
            if (text === lastText || !qrInputRef.current || !formRef.current) return;
            lastText = text;
            qrInputRef.current.value = text;
            formRef.current.requestSubmit();
            setTimeout(() => (lastText = ""), 3000);
          },
          () => {},
        );
      } catch {
        if (!cancelled) {
          setCameraError("No se pudo abrir la cámara. Revisa el permiso o usa el lector USB.");
          setCameraOn(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      const scanner = scannerRef.current;
      scannerRef.current = null;
      scanner
        ?.stop()
        .then(() => scanner.clear())
        .catch(() => {});
    };
  }, [cameraOn]);

  const vehicleChoice = state.status === "error" ? state.vehicleChoice : undefined;

  return (
    <section aria-label="Escaneo de QR" className="flex flex-col gap-4 print:hidden">
      <form
        ref={formRef}
        action={formAction}
        className="border-line flex flex-col gap-4 rounded-2xl border bg-white p-5 shadow-xs"
      >
        <input type="hidden" name="vesselKind" value={vesselKind} />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <QrCode className="text-brand size-5" aria-hidden="true" />
            <h2 className="font-heading text-ink text-xl font-bold">Escanear QR del pasajero</h2>
          </div>
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              setCameraError(null);
              setCameraOn((on) => !on);
            }}
            className="border-line-strong text-ink hover:bg-surface inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border bg-white px-3.5 text-sm font-bold disabled:opacity-50"
          >
            {cameraOn ? (
              <>
                <CameraOff className="size-4" aria-hidden="true" />
                Cerrar cámara
              </>
            ) : (
              <>
                <Camera className="size-4" aria-hidden="true" />
                Escanear con la cámara
              </>
            )}
          </button>
        </div>

        {isFerry && (
          <fieldset className="bg-surface/80 flex flex-col gap-2 rounded-xl p-3 text-sm">
            <legend className="text-ink px-1 text-xs font-bold">El pasajero cruza</legend>
            <div className="flex flex-wrap gap-3">
              <label className="flex cursor-pointer items-center gap-2 font-semibold">
                <input
                  type="radio"
                  name="mode"
                  value="PEDESTRIAN"
                  checked={mode === "PEDESTRIAN"}
                  onChange={() => setMode("PEDESTRIAN")}
                />
                A pie
              </label>
              <label className="flex cursor-pointer items-center gap-2 font-semibold">
                <input
                  type="radio"
                  name="mode"
                  value="VEHICLE"
                  checked={mode === "VEHICLE"}
                  onChange={() => setMode("VEHICLE")}
                />
                Con vehículo
              </label>
            </div>
            <p className="text-ink-muted text-xs">
              Si el pasajero eligió su vehículo en el QR, se detecta automáticamente.
            </p>
          </fieldset>
        )}
        {!isFerry && <input type="hidden" name="mode" value="PEDESTRIAN" />}

        {cameraOn && (
          <div className="overflow-hidden rounded-xl bg-[#0f2433] p-3">
            <div id={CAMERA_ELEMENT_ID} className="mx-auto w-full max-w-sm" />
            <p className="mt-2 text-center text-xs text-white/80">
              Cámara activa · apunta al QR del pasajero
            </p>
          </div>
        )}

        {cameraError && (
          <p role="alert" className="bg-danger-bg text-danger-ink rounded-xl p-3 text-xs font-bold">
            {cameraError}
          </p>
        )}

        <div className="flex flex-col gap-1.5">
          <label htmlFor="qr" className="text-ink text-sm font-bold">
            Código QR (lector USB o entrada manual)
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              ref={qrInputRef}
              id="qr"
              name="qr"
              autoComplete="off"
              autoFocus
              maxLength={200}
              disabled={disabled}
              placeholder="El lector USB escribe aquí el código y presiona Enter"
              className="border-line-strong text-ink focus:border-brand focus:ring-brand/20 min-h-12 flex-1 rounded-xl border bg-white px-3.5 font-mono text-base outline-none focus:ring-3 disabled:bg-slate-100"
            />
            <button
              type="submit"
              disabled={disabled || pending}
              className="bg-brand hover:bg-brand-hover min-h-12 cursor-pointer rounded-xl px-6 text-base font-bold text-white disabled:opacity-50"
            >
              {pending ? "Cobrando…" : "Validar y cobrar"}
            </button>
          </div>
        </div>
      </form>

      {vehicleChoice && (
        <form
          action={formAction}
          className="flex flex-col gap-3 rounded-2xl border-2 border-sky-400 bg-sky-50 p-5"
        >
          <p className="font-heading text-ink text-base font-bold">
            ¿Con qué vehículo cruza {vehicleChoice.passengerName}?
          </p>
          <input type="hidden" name="qr" value={vehicleChoice.qr} />
          <input type="hidden" name="vesselKind" value={vesselKind} />
          <input type="hidden" name="mode" value="VEHICLE" />
          <div className="grid gap-2 sm:grid-cols-2">
            {vehicleChoice.vehicles.map((v) => (
              <button
                key={v.id}
                type="submit"
                name="vehicleId"
                value={v.id}
                disabled={pending}
                className="flex cursor-pointer items-center gap-3 rounded-xl border border-sky-400 bg-white px-4 py-3 text-left text-sm hover:bg-sky-50 disabled:opacity-60"
              >
                <VehicleIcon
                  typeName={v.vehicleTypeName}
                  color={v.color}
                  variant="badge"
                  size="sm"
                />
                <span>
                  <span className="font-mono font-bold">{v.plate}</span> · {v.vehicleTypeName}
                  <span className="text-ink-muted block text-xs">{v.description}</span>
                </span>
              </button>
            ))}
          </div>
          <p className="text-ink-muted text-xs">
            Si el QR venció, pide al pasajero que lo muestre de nuevo y escanéalo otra vez.
          </p>
        </form>
      )}

      <ScanResult state={state} />
    </section>
  );
}

function ScanResult({ state }: { state: ScanState }) {
  if (state.status === "idle") return null;

  if (state.status === "success") {
    const c = state.confirmation;
    return (
      <article
        role="status"
        aria-label="Abordaje registrado"
        className="bg-success-bg text-success-ink rounded-2xl border-2 border-[#1e6b3a] p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex size-12 shrink-0 items-center justify-center rounded-full bg-[#1e6b3a] text-white">
              <Check className="size-6 stroke-[2.5]" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs font-bold tracking-wider uppercase">Abordaje registrado</p>
              <p className="font-heading text-2xl font-bold">{c.passengerName}</p>
            </div>
          </div>

          <div
            aria-label="Número de lugar"
            className="flex flex-col items-center rounded-xl bg-white px-5 py-2 shadow-xs"
          >
            <span className="text-ink-muted text-xs font-semibold">Lugar</span>
            <span className="font-heading text-ink text-4xl leading-none font-bold tabular-nums">
              Lugar {c.seatNumber}
            </span>
          </div>
        </div>

        {c.discountType && (
          <div className="bg-warning-bg text-warning-ink mt-4 flex items-center gap-2.5 rounded-xl p-3 text-sm font-bold">
            <CreditCard className="size-5 shrink-0" aria-hidden="true" />
            <p>
              Descuento {CATEGORY_LABELS[c.discountType]}: revisa su credencial vigente antes de
              dejarlo pasar.
            </p>
          </div>
        )}

        {c.discountAlreadyInUse && (
          <div className="bg-warning-bg text-warning-ink mt-4 flex items-center gap-2.5 rounded-xl p-3 text-sm font-bold">
            <AlertCircle className="size-5 shrink-0" aria-hidden="true" />
            <p>{DISCOUNT_IN_USE_NOTICE}</p>
          </div>
        )}

        {c.vehicle && (
          <div className="mt-4 flex items-center gap-3 rounded-xl border border-sky-300 bg-sky-100/90 p-3 text-sm font-bold text-sky-950">
            <VehicleIcon
              typeName={c.vehicle.vehicleTypeName}
              color={c.vehicle.color}
              variant="badge"
              size="md"
              className="bg-white"
            />
            <p>
              Verifica el vehículo a la vista: {c.vehicle.vehicleTypeName}
              {c.vehicle.color ? ` (${c.vehicle.color})` : ""} · placas{" "}
              <span className="font-mono tracking-wide">{c.vehicle.plate}</span>
            </p>
          </div>
        )}

        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-xs font-semibold opacity-80">Embarcación</dt>
            <dd className="font-bold">
              {c.vesselName} → {c.destinationDockName}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold opacity-80">Tarifa cobrada</dt>
            <dd className="font-bold tabular-nums">
              {CATEGORY_LABELS[c.fareCategory] ?? c.fareCategory} · {pesos(c.amountCents)}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold opacity-80">Saldo restante</dt>
            <dd className="font-bold tabular-nums">{pesos(c.balanceAfterCents)}</dd>
          </div>
        </dl>

        {c.departureClosed && (
          <p className="mt-3 rounded-xl bg-white/80 p-3 text-sm font-bold">
            La embarcación se llenó y se cerró su abordaje.
          </p>
        )}
      </article>
    );
  }

  if (state.code === "VEHICLE_CHOICE_REQUIRED") return null;

  return (
    <article
      role="alert"
      aria-label="Escaneo rechazado"
      className="bg-danger-bg text-danger-ink rounded-2xl border-2 border-[#a32020] p-5"
    >
      <div className="flex items-start gap-3">
        <AlertCircle className="mt-0.5 size-6 shrink-0" aria-hidden="true" />
        <div className="space-y-1">
          <p className="text-xs font-bold tracking-wider uppercase">No se cobró</p>
          <p className="font-heading text-xl font-bold">{state.message}</p>
        </div>
      </div>
      {state.code === "INSUFFICIENT_BALANCE" && state.shortfallCents !== undefined && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <p className="text-sm font-bold tabular-nums">Faltan {pesos(state.shortfallCents)}.</p>
          <Link
            href="/admin/recargas"
            className="bg-brand hover:bg-brand-hover inline-flex min-h-10 items-center rounded-xl px-4 text-sm font-bold text-white"
          >
            Recargar en efectivo
          </Link>
        </div>
      )}
    </article>
  );
}
