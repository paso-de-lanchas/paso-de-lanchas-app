"use client";

import { Check, Flag, History, Map as MapIcon, Navigation, QrCode, XCircle } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import type {
  PassengerBoardingView,
  PassengerTripSummary,
} from "@/application/boarding/boarding-queries";
import { VehicleIcon } from "@/components/vehicles/vehicle-icon";
import { formatSeatList } from "@/domain/boarding/boarding";
import { DISCOUNT_IN_USE_NOTICE } from "@/domain/boarding/discount-eligibility";
import { passengerCancellationPolicy } from "@/domain/boarding/passenger-cancellation";
import {
  formatTripDurationLabel,
  mapDepartureStatusToPassengerPhase,
} from "@/domain/boarding/passenger-trip-status";
import type { FareCategory } from "@/domain/fares/fare";
import { vehicleKindFromTypeName } from "@/domain/vehicles/vehicle-appearance";
import { bodyStyleFor } from "@/domain/vehicles/vehicle-catalog";

import { CancelTicketsDialog } from "../cancel-tickets-dialog";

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

function formatTime(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return timeFormatter.format(date);
}

function formatBoardedTime(iso: string): string {
  const formatted = formatTime(iso);
  return formatted ? `Hoy ${formatted}` : "Hoy";
}

export function BoardedConfirmation({
  boarding,
  reservedTrips = [],
  onBackToQr,
  onDismissFinished,
  onTicketsUpdated,
  onAllCancelled,
}: {
  boarding: PassengerBoardingView;
  reservedTrips?: PassengerTripSummary[];
  onBackToQr?: () => void;
  onDismissFinished?: (boardingId: string) => void;
  onTicketsUpdated?: () => void;
  onAllCancelled?: () => void;
}) {
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelledAll, setCancelledAll] = useState(false);

  const phase = mapDepartureStatusToPassengerPhase(boarding.departureStatus);
  const cancelPolicy = passengerCancellationPolicy({
    vesselKind: boarding.vesselKind,
    departureStatus: boarding.departureStatus,
  });
  const canCancel =
    cancelPolicy.allowed &&
    Boolean(boarding.saleId) &&
    Boolean(boarding.tickets && boarding.tickets.length > 0);
  const seats =
    boarding.seats && boarding.seats.length > 0 ? boarding.seats : [boarding.seatNumber];
  const ticketCount = boarding.ticketCount ?? seats.length;
  const isMulti = ticketCount > 1;
  const displayTotalCents = isMulti
    ? (boarding.totalCents ?? boarding.amountCents)
    : boarding.amountCents;
  const multiSeatsSummary = `${ticketCount} boletos · lugares ${formatSeatList(seats)}`;
  const ticketVehicleLabels = (boarding.tickets ?? [])
    .map((t) => t.vehicleLabel)
    .filter((v): v is string => Boolean(v));

  if (phase === "FINISHED") {
    const arrivedLabel = formatTime(boarding.arrivedAt);
    return (
      <main className="boarded-enter mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-4 pt-[max(env(safe-area-inset-top),1.5rem)] pb-6">
        <p role="status" aria-live="polite" className="sr-only">
          Tu viaje terminó. Llegaste a {boarding.destinationDockName}.
        </p>

        <header className="flex flex-col items-center gap-2.5 pt-2 text-center">
          <span
            aria-hidden="true"
            className="bg-brand-accent flex size-[72px] shrink-0 items-center justify-center rounded-full text-white shadow-[0_6px_18px_rgb(11_94_112/0.25)]"
          >
            <Flag className="size-8 stroke-[2.2]" />
          </span>
          <h1 className="font-heading text-ink text-[26px] leading-tight font-bold tracking-[-0.02em]">
            ¡Llegaste a {boarding.destinationDockName}!
          </h1>
          <p className="text-ink-muted text-[15px]">
            {boarding.originDockName} → {boarding.destinationDockName}
            {arrivedLabel ? ` · Llegada ${arrivedLabel}` : ""}
          </p>
        </header>

        <section
          aria-label="Resumen del viaje terminado"
          className="border-line divide-y divide-[#e4ebf0] rounded-[18px] border bg-white px-4 py-1.5 shadow-[0_1px_2px_rgb(15_36_51/0.04)]"
        >
          <div className="flex items-center justify-between gap-3 py-3 text-[15px]">
            <span className="text-ink-muted">Duración</span>
            <span className="text-ink font-bold tabular-nums">
              {formatTripDurationLabel(boarding.durationMinutes)}
            </span>
          </div>

          <div className="flex items-center justify-between gap-3 py-3 text-[15px]">
            <span className="text-ink-muted">Embarcación</span>
            <span className="text-ink text-right font-bold">{boarding.vesselName}</span>
          </div>

          <div className="flex items-center justify-between gap-3 py-3 text-[15px]">
            <span className="text-ink-muted">{isMulti ? "Lugares" : "Lugar"}</span>
            <span className="text-ink text-right font-bold tabular-nums">
              {isMulti ? multiSeatsSummary : `#${boarding.seatNumber}`}
            </span>
          </div>

          {(boarding.vehiclePlate || boarding.vehicleTypeName) && (
            <div className="flex items-center justify-between gap-3 py-3 text-[15px]">
              <span className="text-ink-muted">Vehículo</span>
              <span className="flex items-center gap-2 text-right">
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
                  {boarding.vehiclePlate
                    ? `${boarding.vehiclePlate}${boarding.vehicleTypeName ? ` · ${boarding.vehicleTypeName}` : ""}`
                    : `${boarding.vehicleTypeName ?? "Vehículo"} · Sin placas`}
                </span>
              </span>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 py-3 text-[15px]">
            <span className="text-ink-muted">Monto pagado</span>
            <span className="text-ink font-bold tabular-nums">
              {currency.format(displayTotalCents / 100)}
            </span>
          </div>
        </section>

        <div className="mt-auto flex flex-col gap-2.5 pt-2">
          <Link
            href="/pasajero/viajes"
            className="pressable bg-brand hover:bg-brand-hover focus-visible:ring-brand-accent/40 flex h-14 w-full cursor-pointer touch-manipulation items-center justify-center gap-2.5 rounded-2xl px-4 text-[17px] font-bold text-white shadow-[0_4px_14px_rgb(11_60_93/0.24)] outline-none focus-visible:ring-4"
          >
            <History className="size-5 shrink-0" aria-hidden="true" />
            Ver mis viajes
          </Link>

          <button
            type="button"
            onClick={() =>
              onDismissFinished ? onDismissFinished(boarding.boardingId) : onBackToQr?.()
            }
            className="pressable border-line text-ink hover:border-brand/40 focus-visible:ring-brand-accent/40 flex h-12 w-full cursor-pointer touch-manipulation items-center justify-center rounded-[14px] border bg-white px-4 text-base font-bold outline-none focus-visible:ring-4"
          >
            Listo
          </button>
        </div>
      </main>
    );
  }

  if (phase === "CANCELLED") {
    return (
      <main className="boarded-enter mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-4 pt-[max(env(safe-area-inset-top),1.5rem)] pb-6">
        <p role="status" aria-live="polite" className="sr-only">
          La salida de {boarding.vesselName} fue cancelada.
        </p>

        <header className="flex flex-col items-center gap-2.5 pt-2 text-center">
          <span
            aria-hidden="true"
            className="bg-danger-bg text-danger-ink flex size-[72px] shrink-0 items-center justify-center rounded-full"
          >
            <XCircle className="size-9" />
          </span>
          <h1 className="font-heading text-ink text-[24px] leading-tight font-bold tracking-[-0.02em]">
            Salida cancelada
          </h1>
          <p className="text-ink-muted text-[15px]">
            La salida de {boarding.vesselName} ({boarding.originDockName} →{" "}
            {boarding.destinationDockName}) fue cancelada. Revisa tu saldo o notificaciones.
          </p>
        </header>

        <div className="mt-auto flex flex-col gap-2.5 pt-2">
          <button
            type="button"
            onClick={() =>
              onDismissFinished ? onDismissFinished(boarding.boardingId) : onBackToQr?.()
            }
            className="pressable bg-brand hover:bg-brand-hover flex h-12 w-full cursor-pointer items-center justify-center rounded-[14px] px-4 text-base font-bold text-white"
          >
            Listo
          </button>
        </div>
      </main>
    );
  }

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

  const departedLabel = formatTime(boarding.departedAt);
  let etaCopy: string | null = null;
  if (boarding.departureStatus === "IN_TRANSIT") {
    etaCopy = departedLabel
      ? `En camino a ${boarding.destinationDockName} · salida ${departedLabel}`
      : `En camino a ${boarding.destinationDockName}`;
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
        {boarding.departureStatus === "IN_TRANSIT"
          ? `En camino a ${boarding.destinationDockName}. Tu lugar es el ${boarding.seatNumber}.`
          : `Abordaste. Tu lugar es el ${boarding.seatNumber}.`}
      </p>

      {/* Encabezado celebratorio */}
      <header className="flex flex-col items-center gap-2.5 pt-1 text-center">
        <span
          aria-hidden="true"
          className={`flex size-[72px] shrink-0 items-center justify-center rounded-full text-white ${
            boarding.departureStatus === "IN_TRANSIT"
              ? "bg-brand-accent shadow-[0_6px_18px_rgb(11_94_112/0.25)]"
              : "bg-[#1e6b3a] shadow-[0_6px_18px_rgb(30_107_58/0.25)]"
          }`}
        >
          {boarding.departureStatus === "IN_TRANSIT" ? (
            <Navigation className="size-8 stroke-[2.2]" />
          ) : (
            <Check className="size-9 stroke-[2.5]" />
          )}
        </span>
        <h1 className="font-heading text-ink text-[26px] leading-tight font-bold tracking-[-0.02em]">
          {boarding.departureStatus === "IN_TRANSIT"
            ? `En camino a ${boarding.destinationDockName}`
            : "¡Listo, abordaste!"}
        </h1>
        <p className="text-ink-muted text-[15px]">
          {boarding.departureStatus === "IN_TRANSIT" && departedLabel
            ? `Salió a las ${departedLabel} · Muelle ${boarding.originDockName}`
            : `${formatBoardedTime(boarding.boardedAt)} · Muelle ${boarding.originDockName}`}
        </p>
      </header>

      {/* Tarjeta azul grande "Tu lugar" */}
      <section
        aria-label={isMulti ? "Tus lugares asignados" : "Tu lugar asignado"}
        className="bg-brand flex flex-col items-center gap-1 rounded-[22px] p-5 text-center text-white shadow-[0_6px_20px_rgb(11_60_93/0.22)]"
      >
        <span className="text-[15px] text-[#cfe3ec]">{isMulti ? "Tus lugares" : "Tu lugar"}</span>
        <span
          className={`font-heading leading-none font-bold tracking-[-0.02em] tabular-nums ${
            isMulti ? "text-4xl" : "text-7xl"
          }`}
        >
          {isMulti ? formatSeatList(seats) : boarding.seatNumber}
        </span>
        {isMulti && (
          <span className="mt-1 text-sm font-bold text-white tabular-nums">
            {multiSeatsSummary}
          </span>
        )}
        <span className="mt-1 text-[15px] text-[#cfe3ec]">{vesselLabel}</span>
      </section>

      {reservedTrips.length > 0 && (
        <section
          aria-label="Boletos apartados en la siguiente lancha"
          className="border-warning-ink/30 bg-warning-bg text-warning-ink flex flex-col gap-1.5 rounded-[18px] border-2 px-4 py-3.5"
        >
          {reservedTrips.map((trip) => {
            const vesselWithCode = trip.vesselCode
              ? `${trip.vesselName} (${trip.vesselCode})`
              : trip.vesselName;
            const seatsText =
              trip.ticketCount > 1
                ? `lugares ${formatSeatList(trip.seats)}`
                : `lugar ${trip.seats[0]}`;
            return (
              <div key={trip.saleId} className="space-y-0.5">
                <p className="font-heading text-base font-bold">
                  + {trip.ticketCount}{" "}
                  {trip.ticketCount === 1 ? "boleto apartado" : "boletos apartados"} en{" "}
                  {trip.vesselName}
                </p>
                <p className="text-xs font-semibold tabular-nums">
                  Lugar apartado en {vesselWithCode} · sale después de la actual · {seatsText}
                </p>
              </div>
            );
          })}
        </section>
      )}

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

        {ticketVehicleLabels.length > 1 ? (
          <div className="flex items-center justify-between gap-3 py-3 text-[15px]">
            <span className="text-ink-muted">Vehículos</span>
            <span className="text-ink text-right font-bold">{ticketVehicleLabels.join(", ")}</span>
          </div>
        ) : (
          (boarding.vehiclePlate || boarding.vehicleTypeName) && (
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
                  {boarding.vehiclePlate
                    ? `${boarding.vehiclePlate}${boarding.vehicleTypeName ? ` · ${boarding.vehicleTypeName}` : ""}`
                    : `${boarding.vehicleTypeName ?? "Vehículo"} · Sin placas`}
                </span>
              </span>
            </div>
          )
        )}

        <div className="flex items-center justify-between gap-3 py-3 text-[15px]">
          <span className="text-ink-muted">
            {isMulti
              ? `Total cobrado (${ticketCount} boletos)`
              : `Cobro (${CATEGORY_LABELS[boarding.fareCategory] ?? boarding.fareCategory})`}
          </span>
          <span className="text-ink font-bold tabular-nums">
            {currency.format(displayTotalCents / 100)}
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
          {boarding.vesselKind === "FERRY"
            ? "Seguir mi transbordador en el mapa"
            : "Seguir mi lancha en el mapa"}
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
            className="pressable border-line-strong text-brand hover:bg-surface focus-visible:ring-brand-accent/40 inline-flex min-h-12 w-full cursor-pointer touch-manipulation items-center justify-center gap-2 rounded-[14px] border bg-white px-4 text-base font-bold outline-none focus-visible:ring-4"
          >
            <QrCode className="size-4 shrink-0" aria-hidden="true" />
            Mostrar mi QR otra vez
          </button>
        )}

        {canCancel && (
          <button
            type="button"
            onClick={() => {
              setCancelledAll(false);
              setCancelOpen(true);
            }}
            className="pressable border-danger-ink/40 text-danger-ink hover:bg-danger-bg focus-visible:ring-danger-ink/30 inline-flex min-h-12 w-full cursor-pointer touch-manipulation items-center justify-center rounded-[14px] border bg-white px-4 text-base font-bold outline-none focus-visible:ring-4"
          >
            Cancelar boletos
          </button>
        )}
      </div>

      {canCancel && boarding.saleId && boarding.tickets && (
        <CancelTicketsDialog
          open={cancelOpen}
          saleId={boarding.saleId}
          vesselName={boarding.vesselName}
          vesselKind={boarding.vesselKind}
          routeLabel={`${boarding.originDockName} → ${boarding.destinationDockName}`}
          tickets={boarding.tickets}
          refund={cancelPolicy.allowed ? cancelPolicy.refund : false}
          onClose={() => {
            setCancelOpen(false);
            if (cancelledAll) {
              if (onAllCancelled) onAllCancelled();
              else onBackToQr?.();
            }
          }}
          onCancelled={(res) => {
            if (res.remainingCount === 0) {
              setCancelledAll(true);
            } else {
              onTicketsUpdated?.();
            }
          }}
        />
      )}
    </main>
  );
}
