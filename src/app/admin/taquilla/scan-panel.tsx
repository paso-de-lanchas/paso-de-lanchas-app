"use client";

import { AlertCircle, Check, CreditCard, Minus, Plus, Printer, QrCode } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";

import type { QrBoardingPreview } from "@/application/boarding/preview-qr-boarding";
import { QrCameraScanner, QrCameraToggleButton } from "@/components/qr/qr-camera-scanner";
import { VehicleIcon } from "@/components/vehicles/vehicle-icon";
import type { DiscountType } from "@/domain/account/discount";
import { formatSeatList, MAX_QR_TICKETS } from "@/domain/boarding/boarding";
import {
  DISCOUNT_IN_USE_NOTICE,
  PHYSICAL_CREDENTIAL_NOTICE,
} from "@/domain/boarding/discount-eligibility";
import type { VesselKind } from "@/domain/fares/fare";
import { vehicleSpaceLabel } from "@/domain/fleet/vehicle-space";

import { confirmQrBoardingAction, scanQrAction, type ScanState } from "./actions";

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

/** Lector de cámara compartido (`QrCameraScanner`), cargado de forma diferida al abrir. */

export function ScanPanel({
  vesselKind,
  isFerry,
  disabled,
}: {
  vesselKind: VesselKind;
  isFerry: boolean;
  disabled: boolean;
}) {
  const [state, setState] = useState<ScanState>({ status: "idle" });
  const [pending, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  const qrInputRef = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<"PEDESTRIAN" | "VEHICLE">("PEDESTRIAN");
  const [cameraOn, setCameraOn] = useState(false);

  const handleCameraScan = useCallback((text: string) => {
    if (!qrInputRef.current || !formRef.current) return;
    qrInputRef.current.value = text;
    formRef.current.requestSubmit();
  }, []);

  function handleScan(formData: FormData) {
    startTransition(async () => {
      const next = await scanQrAction(state, formData);
      setState(next);
    });
  }

  function handleConfirm(formData: FormData) {
    startTransition(async () => {
      const next = await confirmQrBoardingAction(state, formData);
      setState(next);
    });
  }

  function handleCancelPreview() {
    setState({ status: "idle" });
    if (qrInputRef.current) {
      qrInputRef.current.value = "";
      qrInputRef.current.focus();
    }
  }

  // Después de confirmar, cancelar o fallar (salvo elegir vehículo o vista previa), el campo
  // queda vacío y con foco inmediato para el lector USB.
  useEffect(() => {
    if (pending) return;
    if (state.status === "preview") return;
    if (state.status === "error" && state.code === "VEHICLE_CHOICE_REQUIRED") return;
    if (qrInputRef.current) qrInputRef.current.value = "";
    qrInputRef.current?.focus();
  }, [state, pending]);

  const vehicleChoice = state.status === "error" ? state.vehicleChoice : undefined;

  return (
    <section aria-label="Escaneo de QR" className="flex flex-col gap-4">
      <form
        ref={formRef}
        action={handleScan}
        className="border-line flex flex-col gap-4 rounded-2xl border bg-white p-5 shadow-xs print:hidden"
      >
        <input type="hidden" name="vesselKind" value={vesselKind} />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <QrCode className="text-brand size-5" aria-hidden="true" />
            <h2 className="font-heading text-ink text-xl font-bold">Escanear QR del pasajero</h2>
          </div>
          <QrCameraToggleButton
            open={cameraOn}
            disabled={disabled}
            openLabel="Escanear con la cámara"
            closeLabel="Cerrar cámara"
            onToggle={() => setCameraOn((on) => !on)}
            className="border-line-strong text-ink hover:bg-surface inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border bg-white px-3.5 text-sm font-bold disabled:opacity-50"
          />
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

        <QrCameraScanner
          open={cameraOn}
          onOpenChange={setCameraOn}
          hideTrigger
          elementId={CAMERA_ELEMENT_ID}
          onScan={handleCameraScan}
          errorMessage="No se pudo abrir la cámara. Revisa el permiso o usa el lector USB."
        />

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
              className="bg-brand hover:bg-brand-hover min-h-12 cursor-pointer rounded-xl px-6 text-base font-bold text-white transition-colors disabled:opacity-50"
            >
              {pending ? "Validando…" : "Validar QR"}
            </button>
          </div>
        </div>
      </form>

      {vehicleChoice && (
        <form
          action={handleScan}
          className="flex flex-col gap-3 rounded-2xl border-2 border-sky-400 bg-sky-50 p-5 print:hidden"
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
                className="flex cursor-pointer items-center gap-3 rounded-xl border border-sky-400 bg-white px-4 py-3 text-left text-sm transition-colors hover:bg-sky-50 disabled:opacity-60"
              >
                <VehicleIcon
                  typeName={v.vehicleTypeName}
                  color={v.color}
                  variant="badge"
                  size="sm"
                />
                <span>
                  {v.plate ? (
                    <span className="font-mono font-bold">{v.plate}</span>
                  ) : (
                    <span className="font-bold">Sin placas</span>
                  )}{" "}
                  · {v.vehicleTypeName}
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

      {state.status === "preview" && (
        <QrPreviewCard
          key={`${state.preview.qr}-${state.preview.vehicleId ?? "ped"}`}
          preview={state.preview}
          pending={pending}
          onConfirm={handleConfirm}
          onCancel={handleCancelPreview}
        />
      )}

      <ScanResult state={state} />
    </section>
  );
}

function QrPreviewCard({
  preview,
  pending,
  onConfirm,
  onCancel,
}: {
  preview: QrBoardingPreview;
  pending: boolean;
  onConfirm: (formData: FormData) => void;
  onCancel: () => void;
}) {
  const [ticketCount, setTicketCount] = useState(1);
  const [usePhysicalCredential, setUsePhysicalCredential] = useState(false);
  const [physicalCredentialType, setPhysicalCredentialType] = useState<DiscountType>(() =>
    preview.physicalCredentialFares.STUDENT !== null ? "STUDENT" : "INAPAM",
  );
  const confirmButtonRef = useRef<HTMLButtonElement>(null);

  const allCompanions = preview.existingTickets?.hasOwnSeat === true;
  const isExtraVehicle = preview.extraVehicle && preview.vehicle !== null;
  const allPedestrianCompanions = allCompanions && !isExtraVehicle;
  const canUsePhysicalCredential =
    preview.vesselKind === "BOAT" &&
    !allCompanions &&
    !preview.hasAppDiscount &&
    (preview.physicalCredentialFares.STUDENT !== null ||
      preview.physicalCredentialFares.INAPAM !== null);

  useEffect(() => {
    confirmButtonRef.current?.focus();
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onCancel();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onCancel]);

  const effectivePhysicalType: DiscountType | null =
    canUsePhysicalCredential && usePhysicalCredential ? physicalCredentialType : null;
  const physicalFareCents =
    effectivePhysicalType && !preview.discountAlreadyInUse
      ? preview.physicalCredentialFares[effectivePhysicalType]
      : null;

  const holderAmountCents = physicalFareCents ?? preview.holderFare.amountCents;
  const holderCategory =
    effectivePhysicalType && !preview.discountAlreadyInUse && physicalFareCents !== null
      ? effectivePhysicalType
      : preview.holderFare.category;

  const companionCount = ticketCount - 1;
  const currentSeatsCount = Math.min(ticketCount, preview.departure.availableSeats);
  const currentCompanionCount = Math.max(0, currentSeatsCount - 1);
  const reservedCount = Math.max(0, ticketCount - preview.departure.availableSeats);
  const isOverflow = reservedCount > 0 && preview.nextDeparture !== null;
  const currentSaleCents =
    holderAmountCents + currentCompanionCount * preview.companionFare.amountCents;
  const reservedSaleCents = reservedCount * preview.companionFare.amountCents;
  const totalCents = holderAmountCents + companionCount * preview.companionFare.amountCents;
  const balanceAfterCents = preview.balanceCents - totalCents;
  const insufficientBalance = balanceAfterCents < 0;
  const shortfallCents = Math.max(0, totalCents - preview.balanceCents);

  const limitHint =
    preview.nextDeparture &&
    preview.departure.availableSeats < MAX_QR_TICKETS &&
    preview.maxTickets > preview.departure.availableSeats
      ? preview.departure.availableSeats === 1
        ? `Queda 1 lugar en esta lancha · hasta ${preview.maxTickets} apartando en ${preview.nextDeparture.vesselCode}`
        : `Quedan ${preview.departure.availableSeats} lugares en esta lancha · hasta ${preview.maxTickets} apartando en ${preview.nextDeparture.vesselCode}`
      : preview.existingTickets
        ? preview.maxTickets === 1
          ? "Puede comprar 1 boleto más"
          : `Puede comprar hasta ${preview.maxTickets} más`
        : preview.departure.availableSeats < MAX_QR_TICKETS
          ? preview.departure.availableSeats === 1
            ? "Queda 1 lugar"
            : `Quedan ${preview.departure.availableSeats} lugares`
          : `Máximo ${MAX_QR_TICKETS} por QR`;

  const showDiscountInUseNotice =
    preview.discountAlreadyInUse && (preview.hasAppDiscount || usePhysicalCredential);

  return (
    <form
      action={onConfirm}
      aria-label="Vista previa del abordaje"
      className="border-brand/40 flex flex-col gap-4 rounded-2xl border-2 bg-white p-5 shadow-xs print:hidden"
    >
      <input type="hidden" name="qr" value={preview.qr} />
      <input type="hidden" name="vesselKind" value={preview.vesselKind} />
      <input type="hidden" name="mode" value={preview.mode} />
      {preview.vehicleId && <input type="hidden" name="vehicleId" value={preview.vehicleId} />}
      <input type="hidden" name="ticketCount" value={ticketCount} />
      {effectivePhysicalType && (
        <input type="hidden" name="physicalCredential" value={effectivePhysicalType} />
      )}

      {/* Encabezado: titular y saldo */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-brand-accent text-xs font-bold tracking-wider uppercase">
            Confirmar cobro con QR
          </p>
          <p className="font-heading text-ink text-2xl font-bold">{preview.passengerName}</p>
          <p className="text-ink-muted text-xs">
            {preview.departure.vesselName} → {preview.departure.destinationDockName}
          </p>
        </div>
        <div className="bg-surface rounded-xl px-4 py-2 text-right">
          <span className="text-ink-muted block text-xs font-semibold">Saldo disponible</span>
          <span className="font-heading text-ink text-xl font-bold tabular-nums">
            {pesos(preview.balanceCents)}
          </span>
        </div>
      </div>

      {preview.vehicle && (
        <div className="flex items-center gap-3 rounded-xl border border-sky-300 bg-sky-50 p-3 text-sm font-bold text-sky-950">
          <VehicleIcon
            typeName={preview.vehicle.vehicleTypeName}
            color={preview.vehicle.color}
            variant="badge"
            size="sm"
            className="bg-white"
          />
          <span>
            {preview.vehicle.vehicleTypeName}
            {preview.vehicle.color ? ` (${preview.vehicle.color})` : ""}
            {preview.vehicle.plate ? (
              <>
                {" "}
                · placas <span className="font-mono tracking-wide">{preview.vehicle.plate}</span>
              </>
            ) : (
              " · Sin placas"
            )}
          </span>
        </div>
      )}

      {preview.existingTickets && preview.existingTickets.count > 0 && (
        <div
          role="status"
          className="border-brand/30 bg-brand/5 text-ink flex items-start gap-2.5 rounded-xl border p-3 text-sm font-bold"
        >
          <AlertCircle className="text-brand mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>
            Ya tiene {preview.existingTickets.count}{" "}
            {preview.existingTickets.count === 1 ? "boleto" : "boletos"}{" "}
            {preview.vesselKind === "FERRY" ? "en este transbordador" : "en esta lancha"} (
            {preview.existingTickets.seats.length === 1
              ? `lugar ${preview.existingTickets.seats[0]}`
              : `lugares ${formatSeatList(preview.existingTickets.seats)}`}
            ). Puede comprar hasta {preview.maxTickets} más.
          </p>
        </div>
      )}

      {/* Contador de boletos */}
      <div className="border-line flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-slate-50/70 p-3.5">
        <div>
          <p className="text-ink text-base font-bold">Boletos</p>
          <p className="text-ink-muted text-xs">{limitHint}</p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setTicketCount((n) => Math.max(1, n - 1))}
            disabled={pending || ticketCount <= 1}
            aria-label="Quitar un boleto"
            className="border-line-strong text-ink hover:bg-surface flex size-11 cursor-pointer items-center justify-center rounded-xl border bg-white transition-colors disabled:opacity-40"
          >
            <Minus className="size-4" aria-hidden="true" />
          </button>
          <span
            aria-label="Cantidad de boletos"
            className="font-heading text-ink w-9 text-center text-2xl font-bold tabular-nums"
          >
            {ticketCount}
          </span>
          <button
            type="button"
            onClick={() => setTicketCount((n) => Math.min(preview.maxTickets, n + 1))}
            disabled={pending || ticketCount >= preview.maxTickets}
            aria-label="Agregar un boleto"
            className="border-line-strong text-ink hover:bg-surface flex size-11 cursor-pointer items-center justify-center rounded-xl border bg-white transition-colors disabled:opacity-40"
          >
            <Plus className="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Credencial física en taquilla (solo Lancha y sin descuento vigente en la app) */}
      {canUsePhysicalCredential && (
        <div className="border-line flex flex-col gap-2.5 rounded-xl border p-3.5">
          <label className="text-ink flex cursor-pointer items-center gap-2.5 text-sm font-bold">
            <input
              type="checkbox"
              checked={usePhysicalCredential}
              onChange={(e) => setUsePhysicalCredential(e.target.checked)}
              className="size-4 cursor-pointer"
            />
            Mostró credencial en taquilla
          </label>
          {usePhysicalCredential && (
            <div
              role="radiogroup"
              aria-label="Tipo de credencial"
              className="flex flex-wrap gap-3 pl-6"
            >
              {preview.physicalCredentialFares.STUDENT !== null && (
                <label className="text-ink flex cursor-pointer items-center gap-2 text-sm font-semibold">
                  <input
                    type="radio"
                    name="physicalCredentialChoice"
                    value="STUDENT"
                    checked={physicalCredentialType === "STUDENT"}
                    onChange={() => setPhysicalCredentialType("STUDENT")}
                  />
                  Estudiante ({pesos(preview.physicalCredentialFares.STUDENT)})
                </label>
              )}
              {preview.physicalCredentialFares.INAPAM !== null && (
                <label className="text-ink flex cursor-pointer items-center gap-2 text-sm font-semibold">
                  <input
                    type="radio"
                    name="physicalCredentialChoice"
                    value="INAPAM"
                    checked={physicalCredentialType === "INAPAM"}
                    onChange={() => setPhysicalCredentialType("INAPAM")}
                  />
                  INAPAM ({pesos(preview.physicalCredentialFares.INAPAM)})
                </label>
              )}
            </div>
          )}
        </div>
      )}

      {showDiscountInUseNotice && (
        <div className="bg-warning-bg text-warning-ink flex items-center gap-2.5 rounded-xl p-3 text-xs font-bold">
          <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
          <p>{DISCOUNT_IN_USE_NOTICE}</p>
        </div>
      )}

      {isOverflow && preview.nextDeparture && (
        <div
          role="status"
          className="border-warning-ink/30 bg-warning-bg text-warning-ink flex items-start gap-2.5 rounded-xl border p-3 text-sm font-bold"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>
            Caben {currentSeatsCount} en {preview.departure.vesselName}. {reservedCount}{" "}
            {reservedCount === 1 ? "boleto se aparta" : "boletos se apartan"} en{" "}
            {preview.nextDeparture.vesselName} ({preview.nextDeparture.vesselCode}), que está en
            fila.
          </p>
        </div>
      )}

      {/* Desglose y total */}
      <div className="bg-surface/80 space-y-1.5 rounded-xl p-3.5 text-sm">
        {!allCompanions && (
          <div className="flex items-center justify-between gap-2">
            <span className="text-ink-muted">
              Titular ({CATEGORY_LABELS[holderCategory] ?? holderCategory})
            </span>
            <span className="text-ink font-bold tabular-nums">{pesos(holderAmountCents)}</span>
          </div>
        )}
        {isExtraVehicle && preview.vehicle && (
          <div className="flex items-center justify-between gap-2">
            <span className="text-ink-muted">
              Vehículo extra · {preview.vehicle.vehicleTypeName}
              {preview.vehicle.plate ? ` ${preview.vehicle.plate}` : ""}
            </span>
            <span className="text-ink font-bold tabular-nums">{pesos(holderAmountCents)}</span>
          </div>
        )}
        {isOverflow && preview.nextDeparture ? (
          <>
            {(allCompanions ? currentSeatsCount : currentCompanionCount) > 0 && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-ink-muted">
                  Acompañantes en {preview.departure.vesselName} (
                  {allCompanions ? currentSeatsCount : currentCompanionCount} ×{" "}
                  {pesos(preview.companionFare.amountCents)})
                </span>
                <span className="text-ink font-bold tabular-nums">
                  {pesos(
                    (allCompanions ? currentSeatsCount : currentCompanionCount) *
                      preview.companionFare.amountCents,
                  )}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-ink-muted font-semibold">
                Venta actual · {preview.departure.vesselName} ({currentSeatsCount}{" "}
                {currentSeatsCount === 1 ? "boleto" : "boletos"})
              </span>
              <span className="text-ink font-bold tabular-nums">{pesos(currentSaleCents)}</span>
            </div>
            <div className="border-line/70 flex items-center justify-between gap-2 border-t pt-1.5">
              <span className="text-warning-ink font-semibold">
                Apartados · {preview.nextDeparture.vesselName} ({preview.nextDeparture.vesselCode})
                ({reservedCount} × {pesos(preview.companionFare.amountCents)})
              </span>
              <span className="text-warning-ink font-bold tabular-nums">
                {pesos(reservedSaleCents)}
              </span>
            </div>
          </>
        ) : (
          (allPedestrianCompanions ? ticketCount : companionCount) > 0 && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-ink-muted">
                Acompañantes ({allPedestrianCompanions ? ticketCount : companionCount} ×{" "}
                {pesos(preview.companionFare.amountCents)})
              </span>
              <span className="text-ink font-bold tabular-nums">
                {pesos(
                  (allPedestrianCompanions ? ticketCount : companionCount) *
                    preview.companionFare.amountCents,
                )}
              </span>
            </div>
          )
        )}
        <div className="border-line flex items-center justify-between gap-2 border-t pt-2">
          <span className="text-ink text-base font-bold">Total</span>
          <span
            className={`font-heading text-2xl font-bold tabular-nums ${
              insufficientBalance ? "text-danger-ink" : "text-ink"
            }`}
          >
            {pesos(totalCents)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-ink-muted">Saldo después</span>
          <span
            className={`font-bold tabular-nums ${
              insufficientBalance ? "text-danger-ink" : "text-ink"
            }`}
          >
            {pesos(balanceAfterCents)}
          </span>
        </div>
      </div>

      {isExtraVehicle && preview.vehicle && (
        <p className="text-ink-muted -mt-2 text-xs">
          Incluye el lugar del conductor y 1 espacio de{" "}
          {vehicleSpaceLabel(preview.vehicle.vehicleSpace).toLowerCase()}.
        </p>
      )}

      {insufficientBalance && (
        <div
          role="alert"
          className="bg-danger-bg text-danger-ink flex flex-wrap items-center justify-between gap-3 rounded-xl p-3 text-sm font-bold"
        >
          <span>Saldo insuficiente: faltan {pesos(shortfallCents)}.</span>
          <Link
            href="/admin/recargas"
            className="bg-brand hover:bg-brand-hover inline-flex min-h-10 items-center rounded-xl px-3.5 text-xs font-bold text-white"
          >
            Recargar en efectivo
          </Link>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2.5">
        <button
          ref={confirmButtonRef}
          type="submit"
          autoFocus
          disabled={pending || insufficientBalance}
          className="bg-brand hover:bg-brand-hover min-h-12 flex-1 cursor-pointer rounded-xl px-5 text-base font-bold text-white transition-colors disabled:cursor-not-allowed disabled:opacity-50"
        >
          {pending
            ? "Cobrando…"
            : `Cobrar ${ticketCount} ${ticketCount === 1 ? "boleto" : "boletos"}`}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={pending}
          className="border-line-strong text-ink hover:bg-surface min-h-12 cursor-pointer rounded-xl border bg-white px-5 text-sm font-bold transition-colors disabled:opacity-50"
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}

function ScanResult({ state }: { state: ScanState }) {
  if (state.status === "idle" || state.status === "preview") return null;

  if (state.status === "success") {
    const c = state.confirmation;
    const isMulti = c.ticketCount > 1;
    const currentIsMulti = c.seats.length > 1;
    const seatsSummary = c.reserved
      ? `${c.seats.length} ${c.seats.length === 1 ? "boleto" : "boletos"} en ${c.vesselName} · ${currentIsMulti ? `lugares ${formatSeatList(c.seats)}` : `lugar ${c.seats[0]}`}`
      : `${c.ticketCount} boletos · lugares ${formatSeatList(c.seats)}`;
    const hasPrintableTickets =
      c.companionTickets.length > 0 || (c.reserved !== null && c.reserved.ticketCodes.length > 0);
    const totalPrintableCount =
      c.companionTickets.length + (c.reserved ? c.reserved.ticketCodes.length : 0);
    const reservedUnitCents =
      c.reserved && c.reserved.seats.length > 0
        ? Math.round(c.reserved.totalCents / c.reserved.seats.length)
        : 0;

    return (
      <article
        role="status"
        aria-label="Abordaje registrado"
        className="bg-success-bg text-success-ink rounded-2xl border-2 border-[#1e6b3a] p-5 print:border-0 print:bg-white print:p-0 print:text-black"
      >
        <div className="flex flex-wrap items-center justify-between gap-4 print:hidden">
          <div className="flex items-center gap-3">
            <div className="flex size-12 shrink-0 items-center justify-center rounded-full bg-[#1e6b3a] text-white">
              <Check className="size-6 stroke-[2.5]" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs font-bold tracking-wider uppercase">Abordaje registrado</p>
              <p className="font-heading text-2xl font-bold">{c.passengerName}</p>
              {isMulti && <p className="text-sm font-bold tabular-nums">{seatsSummary}</p>}
            </div>
          </div>

          <div
            aria-label={currentIsMulti ? "Lugares asignados" : "Número de lugar"}
            className="flex flex-col items-center rounded-xl bg-white px-5 py-2 shadow-xs"
          >
            <span className="text-ink-muted text-xs font-semibold">
              {currentIsMulti ? "Lugares" : "Lugar"}
            </span>
            <span className="font-heading text-ink text-4xl leading-none font-bold tabular-nums">
              {currentIsMulti ? formatSeatList(c.seats) : `Lugar ${c.seatNumber}`}
            </span>
          </div>
        </div>

        {c.reserved && (
          <div className="border-warning-ink/30 bg-warning-bg text-warning-ink mt-4 flex items-center gap-2.5 rounded-xl border p-3 text-sm font-bold print:hidden">
            <AlertCircle className="size-5 shrink-0" aria-hidden="true" />
            <p>
              + {c.reserved.seats.length}{" "}
              {c.reserved.seats.length === 1 ? "boleto apartado" : "boletos apartados"} en{" "}
              {c.reserved.vesselName} ({c.reserved.vesselCode}) ·{" "}
              {c.reserved.seats.length === 1
                ? `lugar ${c.reserved.seats[0]}`
                : `lugares ${formatSeatList(c.reserved.seats)}`}
            </p>
          </div>
        )}

        {c.discountType && !c.physicalCredential && (
          <div className="bg-warning-bg text-warning-ink mt-4 flex items-center gap-2.5 rounded-xl p-3 text-sm font-bold print:hidden">
            <CreditCard className="size-5 shrink-0" aria-hidden="true" />
            <p>
              Descuento {CATEGORY_LABELS[c.discountType]}: revisa su credencial vigente antes de
              dejarlo pasar.
            </p>
          </div>
        )}

        {c.physicalCredential && (
          <div className="bg-warning-bg text-warning-ink mt-4 flex items-center gap-2.5 rounded-xl p-3 text-sm font-bold print:hidden">
            <CreditCard className="size-5 shrink-0" aria-hidden="true" />
            <p>
              {PHYSICAL_CREDENTIAL_NOTICE} ({CATEGORY_LABELS[c.physicalCredential]})
            </p>
          </div>
        )}

        {c.discountAlreadyInUse && (
          <div className="bg-warning-bg text-warning-ink mt-4 flex items-center gap-2.5 rounded-xl p-3 text-sm font-bold print:hidden">
            <AlertCircle className="size-5 shrink-0" aria-hidden="true" />
            <p>{DISCOUNT_IN_USE_NOTICE}</p>
          </div>
        )}

        {c.vehicle && (
          <div className="mt-4 flex items-center gap-3 rounded-xl border border-sky-300 bg-sky-100/90 p-3 text-sm font-bold text-sky-950 print:hidden">
            <VehicleIcon
              typeName={c.vehicle.vehicleTypeName}
              color={c.vehicle.color}
              variant="badge"
              size="md"
              className="bg-white"
            />
            <p>
              Verifica el vehículo a la vista: {c.vehicle.vehicleTypeName}
              {c.vehicle.color ? ` (${c.vehicle.color})` : ""}
              {c.vehicle.plate ? (
                <>
                  {" "}
                  · placas <span className="font-mono tracking-wide">{c.vehicle.plate}</span>
                </>
              ) : (
                " · Sin placas"
              )}
            </p>
          </div>
        )}

        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3 print:hidden">
          <div>
            <dt className="text-xs font-semibold opacity-80">Embarcación</dt>
            <dd className="font-bold">
              {c.vesselName} → {c.destinationDockName}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold opacity-80">
              {isMulti ? "Total cobrado" : "Tarifa cobrada"}
            </dt>
            <dd className="font-bold tabular-nums">
              {isMulti
                ? pesos(c.totalCents)
                : `${CATEGORY_LABELS[c.fareCategory] ?? c.fareCategory} · ${pesos(c.amountCents)}`}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold opacity-80">Saldo restante</dt>
            <dd className="font-bold tabular-nums">{pesos(c.balanceAfterCents)}</dd>
          </div>
        </dl>

        {hasPrintableTickets && (
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
              <p className="text-xs font-bold tracking-wider uppercase">
                Boletos de acompañantes ({totalPrintableCount})
              </p>
              <button
                type="button"
                onClick={() => window.print()}
                className="border-line-strong text-ink hover:bg-surface inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border bg-white px-3.5 text-xs font-bold transition-colors"
              >
                <Printer className="size-4" aria-hidden="true" />
                Imprimir boletos
              </button>
            </div>
            <div className="flex flex-wrap gap-3">
              {c.companionTickets.map((ticket, idx) => (
                <div
                  key={ticket.ticketCode}
                  className="print-ticket-block border-brand text-ink flex min-w-[170px] flex-1 flex-col gap-1 rounded-2xl border-2 border-dashed bg-white p-3.5 sm:flex-none"
                >
                  <span
                    className="text-ink-muted font-mono text-xs font-bold"
                    aria-label="Código del boleto"
                  >
                    BOLETO {ticket.ticketCode}
                  </span>
                  <span className="font-heading text-2xl font-bold tabular-nums">
                    Lugar {ticket.seatNumber}
                  </span>
                  <span className="text-xs font-semibold">
                    {c.vesselName} → {c.destinationDockName}
                  </span>
                  <span className="text-ink-muted text-xs">
                    {c.extraVehicle && idx === 0 && c.vehicle
                      ? `Vehículo · ${c.vehicle.plate ?? c.vehicle.vehicleTypeName}`
                      : `Acompañante de ${c.passengerName}`}{" "}
                    · {pesos(ticket.amountCents)}
                  </span>
                </div>
              ))}
              {c.reserved &&
                c.reserved.ticketCodes.map((code, idx) => {
                  const seat = c.reserved!.seats[idx]!;
                  return (
                    <div
                      key={code}
                      className="print-ticket-block border-warning-ink text-ink flex min-w-[190px] flex-1 flex-col gap-1 rounded-2xl border-2 border-dashed bg-white p-3.5 sm:flex-none"
                    >
                      <span
                        className="text-ink-muted font-mono text-xs font-bold"
                        aria-label="Código del boleto"
                      >
                        BOLETO {code}
                      </span>
                      <span className="text-warning-ink text-xs font-bold tabular-nums">
                        Apartado · {c.reserved!.vesselCode} · lugar {seat}
                      </span>
                      <span className="font-heading text-2xl font-bold tabular-nums">
                        Lugar {seat}
                      </span>
                      <span className="text-xs font-semibold">
                        {c.reserved!.vesselName} → {c.destinationDockName}
                      </span>
                      <span className="text-ink-muted text-xs">
                        Acompañante de {c.passengerName} · {pesos(reservedUnitCents)}
                      </span>
                    </div>
                  );
                })}
            </div>
          </div>
        )}

        {c.departureClosed && (
          <p className="mt-3 rounded-xl bg-white/80 p-3 text-sm font-bold print:hidden">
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
      className="bg-danger-bg text-danger-ink rounded-2xl border-2 border-[#a32020] p-5 print:hidden"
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
