"use client";

import { Check, Map as MapIcon } from "lucide-react";
import Link from "next/link";

import type { PassengerBoardingView } from "@/application/boarding/boarding-queries";
import { VehicleIcon } from "@/components/vehicles/vehicle-icon";
import { DISCOUNT_IN_USE_NOTICE } from "@/domain/boarding/discount-eligibility";
import type { FareCategory } from "@/domain/fares/fare";
import { vehicleKindFromTypeName } from "@/domain/vehicles/vehicle-appearance";
import { bodyStyleFor } from "@/domain/vehicles/vehicle-catalog";

const currency = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });

const timeFormatter = new Intl.DateTimeFormat("es-MX", {
  timeZone: "America/Mexico_City",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const CATEGORY_LABELS: Record<FareCategory, string> = {
  GENERAL: "tarifa general",
  STUDENT: "estudiante",
  INAPAM: "INAPAM",
  PEDESTRIAN: "peatón",
  VEHICLE: "vehículo",
};

function formatBoardedTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Hoy";
  return `Hoy ${timeFormatter.format(date)}`;
}

export function BoardedConfirmation({
  boarding,
  onBackToQr,
}: {
  boarding: PassengerBoardingView;
  onBackToQr?: () => void;
}) {
  const ratio =
    boarding.passengerCapacity > 0
      ? Math.min(1, Math.max(0, boarding.occupiedSeats / boarding.passengerCapacity))
      : 0;
  const vesselLabel = [
    `de ${boarding.passengerCapacity}`,
    boarding.vesselName,
    boarding.vesselColor,
  ]
    .filter(Boolean)
    .join(" · ");

  const occupancyTitle =
    boarding.vesselKind === "FERRY"
      ? "El transbordador sale al llenarse"
      : "La lancha sale al llenarse";

  let etaCopy: string | null = null;
  if (boarding.departureStatus === "IN_TRANSIT") {
    etaCopy = "La embarcación ya está en camino.";
  } else if (boarding.departureStatus === "BOARDING_CLOSED") {
    etaCopy = "Abordaje cerrado · por salir";
  } else if (
    boarding.estimatedDepartureMinutes !== null &&
    boarding.estimatedDepartureMinutes > 0 &&
    boarding.estimatedDepartureLabel
  ) {
    etaCopy = `Salida estimada en ~${boarding.estimatedDepartureLabel} según el ritmo de abordaje`;
  } else if (boarding.estimatedDepartureMinutes === 0) {
    etaCopy = "Por salir";
  }

  return (
    <main className="boarded-enter mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-4 pt-[max(env(safe-area-inset-top),1.5rem)] pb-6">
      <p role="status" aria-live="polite" className="sr-only">
        Abordaste. Tu lugar es el {boarding.seatNumber}.
      </p>

      {/* Encabezado celebratorio */}
      <header className="flex flex-col items-center gap-2.5 pt-1 text-center">
        <span
          aria-hidden="true"
          className="flex size-[72px] shrink-0 items-center justify-center rounded-full bg-[#1e6b3a] text-white shadow-[0_6px_18px_rgb(30_107_58/0.25)]"
        >
          <Check className="size-9 stroke-[2.5]" />
        </span>
        <h1 className="font-heading text-ink text-[26px] leading-tight font-bold tracking-[-0.02em]">
          ¡Listo, abordaste!
        </h1>
        <p className="text-ink-muted text-[15px]">
          {formatBoardedTime(boarding.boardedAt)} · Muelle {boarding.originDockName}
        </p>
      </header>

      {/* Tarjeta azul grande "Tu lugar" */}
      <section
        aria-label="Tu lugar asignado"
        className="bg-brand flex flex-col items-center gap-1 rounded-[22px] p-5 text-center text-white shadow-[0_6px_20px_rgb(11_60_93/0.22)]"
      >
        <span className="text-[15px] text-[#cfe3ec]">Tu lugar</span>
        <span className="font-heading text-7xl leading-none font-bold tracking-[-0.02em] tabular-nums">
          {boarding.seatNumber}
        </span>
        <span className="mt-1 text-[15px] text-[#cfe3ec]">{vesselLabel}</span>
      </section>

      {/* Detalles del viaje y cobro */}
      <section
        aria-label="Detalle del abordaje"
        className="border-line divide-y divide-[#e4ebf0] rounded-[18px] border bg-white px-4 py-1.5 shadow-[0_1px_2px_rgb(15_36_51/0.04)]"
      >
        <div className="flex items-center justify-between gap-3 py-3 text-[15px]">
          <span className="text-ink-muted">Sentido</span>
          <span className="text-ink text-right font-bold">
            {boarding.originDockName} → {boarding.destinationDockName}
          </span>
        </div>

        {boarding.driverFirstName && (
          <div className="flex items-center justify-between gap-3 py-3 text-[15px]">
            <span className="text-ink-muted">Chofer</span>
            <span className="text-ink font-bold">{boarding.driverFirstName}</span>
          </div>
        )}

        {boarding.vehiclePlate && (
          <div className="flex items-center justify-between gap-3 py-3 text-[15px]">
            <span className="text-ink-muted">Vehículo</span>
            <span className="flex items-center gap-2.5 text-right">
              <VehicleIcon
                typeName={boarding.vehicleTypeName}
                color={boarding.vehicleColor}
                bodyStyle={bodyStyleFor({
                  kind: vehicleKindFromTypeName(boarding.vehicleTypeName ?? ""),
                  brand: boarding.vehicleBrand,
                  model: boarding.vehicleModel,
                })}
                variant="badge"
                size="sm"
              />
              <span className="text-ink font-bold">
                {boarding.vehiclePlate}
                {boarding.vehicleTypeName ? ` · ${boarding.vehicleTypeName}` : ""}
              </span>
            </span>
          </div>
        )}

        <div className="flex items-center justify-between gap-3 py-3 text-[15px]">
          <span className="text-ink-muted">
            Cobro ({CATEGORY_LABELS[boarding.fareCategory] ?? boarding.fareCategory})
          </span>
          <span className="text-ink font-bold tabular-nums">
            {currency.format(boarding.amountCents / 100)}
          </span>
        </div>

        {boarding.discountAlreadyInUse && (
          <div className="py-3">
            <p className="bg-warning-bg text-warning-ink rounded-xl px-3 py-2 text-xs font-bold">
              {DISCOUNT_IN_USE_NOTICE}
            </p>
          </div>
        )}

        {boarding.balanceAfterCents !== null && (
          <div className="flex items-center justify-between gap-3 py-3 text-[15px]">
            <span className="text-ink-muted">Saldo restante</span>
            <span className="text-ink font-bold tabular-nums">
              {currency.format(boarding.balanceAfterCents / 100)}
            </span>
          </div>
        )}
      </section>

      {/* Ocupación de la embarcación */}
      <section
        aria-label="Ocupación de la embarcación"
        className="border-line flex flex-col gap-2 rounded-[18px] border bg-white p-4 shadow-[0_1px_2px_rgb(15_36_51/0.04)]"
      >
        <div className="flex items-center justify-between gap-2 text-[15px]">
          <span className="text-ink font-bold">{occupancyTitle}</span>
          <span className="text-ink font-bold tabular-nums">
            {boarding.occupiedSeats} / {boarding.passengerCapacity}
          </span>
        </div>
        <div aria-hidden="true" className="h-2.5 w-full overflow-hidden rounded-full bg-[#e4ebf0]">
          <div
            className="bg-brand-accent h-full w-full origin-left transition-transform duration-300 ease-out motion-reduce:transition-none"
            style={{ transform: `scaleX(${ratio})` }}
          />
        </div>
        {etaCopy && <p className="text-ink-muted text-sm">{etaCopy}</p>}
      </section>

      {/* Acciones */}
      <div className="mt-auto flex flex-col gap-2.5 pt-1">
        <Link
          href="/pasajero#mapa-en-vivo"
          className="pressable bg-brand-accent hover:bg-brand focus-visible:ring-brand-accent/40 flex h-14 w-full cursor-pointer touch-manipulation items-center justify-center gap-2.5 rounded-2xl px-4 text-[17px] font-bold text-white shadow-[0_4px_14px_rgb(11_94_112/0.24)] outline-none focus-visible:ring-4"
        >
          <MapIcon className="size-5 shrink-0" aria-hidden="true" />
          Seguir mi lancha en el mapa
        </Link>

        <Link
          href="/pasajero"
          className="pressable border-line text-ink hover:border-brand/40 focus-visible:ring-brand-accent/40 flex h-12 w-full cursor-pointer touch-manipulation items-center justify-center rounded-[14px] border bg-white px-4 text-base font-bold outline-none focus-visible:ring-4"
        >
          Volver al inicio
        </Link>

        {onBackToQr && (
          <button
            type="button"
            onClick={onBackToQr}
            className="text-brand-accent decoration-brand-accent/40 hover:decoration-brand-accent focus-visible:ring-brand-accent/40 inline-flex min-h-11 cursor-pointer touch-manipulation items-center justify-center rounded text-sm font-bold underline underline-offset-4 outline-none focus-visible:ring-2"
          >
            Volver a mi QR
          </button>
        )}
      </div>
    </main>
  );
}
