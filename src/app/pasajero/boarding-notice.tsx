"use client";

import { CircleCheck, Flag, History, Navigation, Ship, XCircle } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import type {
  PassengerBoardingView,
  PassengerTripSummary,
} from "@/application/boarding/boarding-queries";
import { formatSeatList } from "@/domain/boarding/boarding";
import {
  formatTripDurationLabel,
  passengerBoardingPollMs,
} from "@/domain/boarding/passenger-trip-status";
import { dismissFinishedBoardingId, getDismissedFinishedBoardingId } from "@/lib/offline-storage";

import { CancelTicketsDialog } from "./cancel-tickets-dialog";

const STATUS_LABELS: Record<PassengerBoardingView["departureStatus"], string> = {
  BOARDING: "Abordando",
  BOARDING_CLOSED: "Abordaje cerrado, por salir",
  IN_TRANSIT: "En camino",
  FINISHED: "Viaje terminado",
  CANCELLED: "Salida cancelada",
};

const TRIP_STATUS_LABELS: Record<PassengerTripSummary["departureStatus"], string> = {
  QUEUED: "Apartado",
  BOARDING: STATUS_LABELS.BOARDING,
  BOARDING_CLOSED: STATUS_LABELS.BOARDING_CLOSED,
  IN_TRANSIT: STATUS_LABELS.IN_TRANSIT,
};

const currency = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });

const timeFormatter = new Intl.DateTimeFormat("es-MX", {
  timeZone: "America/Mexico_City",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function formatTime(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return timeFormatter.format(d);
}

/**
 * Aviso en el inicio del pasajero cuando aborda, cruza y termina su viaje (RF-051).
 * Consulta periódicamente mientras la pantalla esté visible y con internet para detectar
 * nuevos abordajes incluso después de que el viaje anterior haya terminado o sido cancelado.
 */
export function BoardingNotice({
  initial,
  initialTrips = [],
  userId,
}: {
  initial: PassengerBoardingView | null;
  initialTrips?: PassengerTripSummary[];
  userId: string;
}) {
  const [boarding, setBoarding] = useState(initial);
  const [trips, setTrips] = useState<PassengerTripSummary[]>(initialTrips);
  const [dismissedId, setDismissedId] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<PassengerTripSummary | null>(null);

  useEffect(() => {
    queueMicrotask(() => {
      setDismissedId(getDismissedFinishedBoardingId(userId));
    });
  }, [userId]);

  const pollMs = passengerBoardingPollMs(boarding?.departureStatus ?? null, "home");

  const refreshFromServer = useCallback(async () => {
    if (!navigator.onLine || document.visibilityState !== "visible") return;
    try {
      const response = await fetch("/api/pasajero/abordaje", { cache: "no-store" });
      if (!response.ok) return;
      const body = (await response.json()) as {
        boarding: PassengerBoardingView | null;
        trips?: PassengerTripSummary[];
      };
      setBoarding(body.boarding);
      if (Array.isArray(body.trips)) {
        setTrips(body.trips);
      }
    } catch {
      // Sin internet: se conserva lo último que se mostró.
    }
  }, []);

  useEffect(() => {
    const id = setInterval(() => void refreshFromServer(), pollMs);
    return () => clearInterval(id);
  }, [pollMs, refreshFromServer]);

  const cancelDialog = (
    <CancelTicketsDialog
      open={cancelTarget !== null}
      saleId={cancelTarget?.saleId ?? ""}
      vesselName={cancelTarget?.vesselName ?? ""}
      vesselKind={cancelTarget?.vesselKind ?? "BOAT"}
      routeLabel={
        cancelTarget ? `${cancelTarget.originDockName} → ${cancelTarget.destinationDockName}` : ""
      }
      tickets={cancelTarget?.tickets ?? []}
      refund={cancelTarget?.cancellation.refund ?? false}
      onClose={() => setCancelTarget(null)}
      onCancelled={() => {
        void refreshFromServer();
      }}
    />
  );

  // Varios viajes en curso a la vez (o un único viaje apartado en fila): muestra tarjeta por salida.
  const onlyReservedTrip = trips.length === 1 && trips[0]!.departureStatus === "QUEUED";
  if (trips.length > 1 || (onlyReservedTrip && !boarding)) {
    return (
      <>
        <section aria-labelledby="active-trips-heading" className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2
              id="active-trips-heading"
              className="font-heading text-ink text-lg font-bold tracking-[-0.02em]"
            >
              {trips.length > 1 ? "Tus viajes en curso" : "Tu lugar apartado"}
            </h2>
            {trips.length > 1 && (
              <span className="bg-brand/10 text-brand rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums">
                {trips.length} viajes
              </span>
            )}
          </div>

          <div className="flex flex-col gap-3">
            {trips.map((trip) => {
              const tripQueued = trip.departureStatus === "QUEUED";
              const tripInTransit = trip.departureStatus === "IN_TRANSIT";
              const tripIsMulti = trip.ticketCount > 1;
              const seatsSummary = tripIsMulti
                ? `${trip.ticketCount} boletos · lugares ${formatSeatList(trip.seats)}`
                : `Lugar ${trip.seats[0]}`;
              const vesselWithCode = trip.vesselCode
                ? `${trip.vesselName} (${trip.vesselCode})`
                : trip.vesselName;
              const vehicleLabels = trip.tickets
                .map((t) => t.vehicleLabel)
                .filter((v): v is string => Boolean(v));
              return (
                <article
                  key={trip.departureId}
                  className={`rounded-2xl border-2 p-4 ${
                    tripQueued
                      ? "border-warning-ink/30 bg-warning-bg text-warning-ink"
                      : tripInTransit
                        ? "border-brand-accent/30 bg-[#eef7f9] text-[#0b3c5d]"
                        : "border-success-ink/25 bg-success-bg text-success-ink"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold tracking-wider uppercase">
                      <Ship className="size-4 shrink-0" aria-hidden="true" />
                      {trip.vesselKind === "FERRY" ? "Transbordador" : "Lancha"} · {trip.vesselName}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                        tripQueued
                          ? "bg-warning-ink/12 text-warning-ink"
                          : tripInTransit
                            ? "bg-brand-accent/15 text-[#0b3c5d]"
                            : "bg-success-ink/12 text-success-ink"
                      }`}
                    >
                      {TRIP_STATUS_LABELS[trip.departureStatus]}
                    </span>
                  </div>

                  {tripQueued && (
                    <p className="mt-1.5 text-sm font-bold">
                      Lugar apartado en {vesselWithCode} · sale después de la actual
                    </p>
                  )}

                  <p className="font-heading mt-2 text-xl leading-tight font-bold tabular-nums">
                    {seatsSummary}
                  </p>

                  <p className="mt-1 text-xs tabular-nums opacity-90">
                    {trip.originDockName} → {trip.destinationDockName} · Pagaste{" "}
                    {currency.format(trip.totalCents / 100)}
                    {vehicleLabels.length > 0 ? ` · ${vehicleLabels.join(", ")}` : ""}
                  </p>

                  {trip.cancellation.allowed && (
                    <div className="mt-3">
                      <button
                        type="button"
                        onClick={() => setCancelTarget(trip)}
                        className="border-danger-ink/40 text-danger-ink hover:bg-danger-bg focus-visible:ring-danger-ink/30 inline-flex min-h-11 cursor-pointer touch-manipulation items-center justify-center rounded-xl border bg-white px-4 text-sm font-bold outline-none focus-visible:ring-4"
                      >
                        Cancelar boletos
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
        {cancelDialog}
      </>
    );
  }

  if (!boarding) return cancelTarget ? cancelDialog : null;

  const seats =
    boarding.seats && boarding.seats.length > 0 ? boarding.seats : [boarding.seatNumber];
  const ticketCount = boarding.ticketCount ?? seats.length;
  const isMulti = ticketCount > 1;
  const displayTotalCents = isMulti
    ? (boarding.totalCents ?? boarding.amountCents)
    : boarding.amountCents;
  const multiSeatsSummary = `${ticketCount} boletos · lugares ${formatSeatList(seats)}`;

  const isTerminal =
    boarding.departureStatus === "FINISHED" || boarding.departureStatus === "CANCELLED";
  if (isTerminal && dismissedId === boarding.boardingId) {
    return null;
  }

  function handleDismiss() {
    if (!boarding) return;
    dismissFinishedBoardingId(userId, boarding.boardingId);
    setDismissedId(boarding.boardingId);
  }

  if (boarding.departureStatus === "FINISHED") {
    const arrivedLabel = formatTime(boarding.arrivedAt);
    return (
      <section
        role="status"
        aria-live="polite"
        aria-label="Viaje terminado"
        className="boarded-enter border-brand-accent/30 text-ink rounded-2xl border-2 bg-white p-5 shadow-[0_4px_16px_rgb(11_94_112/0.12)]"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="bg-brand-accent flex size-10 shrink-0 items-center justify-center rounded-full text-white"
            >
              <Flag className="size-5" />
            </span>
            <div>
              <p className="text-brand-accent text-xs font-bold tracking-wider uppercase">
                Viaje terminado
              </p>
              <h2 className="font-heading text-ink text-xl leading-tight font-bold">
                ¡Llegaste a {boarding.destinationDockName}!
              </h2>
            </div>
          </div>
          {arrivedLabel && (
            <span className="bg-surface text-ink-muted shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums">
              {arrivedLabel}
            </span>
          )}
        </div>

        <dl className="border-line mt-4 grid grid-cols-2 gap-3 border-t pt-3 text-xs sm:grid-cols-4">
          <div>
            <dt className="text-ink-muted">Duración</dt>
            <dd className="text-ink mt-0.5 font-bold tabular-nums">
              {formatTripDurationLabel(boarding.durationMinutes)}
            </dd>
          </div>
          <div>
            <dt className="text-ink-muted">Embarcación</dt>
            <dd className="text-ink mt-0.5 font-bold">{boarding.vesselName}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">{isMulti ? "Lugares" : "Lugar"}</dt>
            <dd className="text-ink mt-0.5 font-bold tabular-nums">
              {isMulti ? multiSeatsSummary : `#${boarding.seatNumber}`}
            </dd>
          </div>
          <div>
            <dt className="text-ink-muted">Monto</dt>
            <dd className="text-ink mt-0.5 font-bold tabular-nums">
              {currency.format(displayTotalCents / 100)}
            </dd>
          </div>
        </dl>

        {(boarding.vehiclePlate || boarding.vehicleTypeName) && (
          <p className="text-ink-muted mt-2 text-xs">
            Vehículo:{" "}
            <strong className="text-ink">
              {boarding.vehiclePlate ?? boarding.vehicleTypeName}
            </strong>
            {boarding.vehiclePlate && boarding.vehicleTypeName
              ? ` · ${boarding.vehicleTypeName}`
              : !boarding.vehiclePlate
                ? " · Sin placas"
                : ""}
          </p>
        )}

        <div className="mt-4 flex flex-wrap gap-2">
          <Link
            href="/pasajero/viajes"
            className="pressable bg-brand hover:bg-brand-hover inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold text-white"
          >
            <History className="size-4" aria-hidden="true" />
            Ver mis viajes
          </Link>
          <button
            type="button"
            onClick={handleDismiss}
            className="pressable border-line-strong text-ink hover:bg-surface min-h-11 cursor-pointer rounded-xl border bg-white px-5 text-sm font-bold"
          >
            Listo
          </button>
        </div>
      </section>
    );
  }

  if (boarding.departureStatus === "CANCELLED") {
    return (
      <section
        role="status"
        aria-live="polite"
        aria-label="Salida cancelada"
        className="boarded-enter border-danger-ink/30 bg-danger-bg text-danger-ink rounded-2xl border-2 p-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <XCircle className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-heading text-base font-bold">Salida cancelada</p>
              <p className="text-xs">
                {boarding.vesselName} ({boarding.originDockName} → {boarding.destinationDockName})
                fue cancelada. Revisa tu saldo y notificaciones.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleDismiss}
            className="border-danger-ink/40 min-h-9 shrink-0 cursor-pointer rounded-lg border bg-white px-3 text-xs font-bold"
          >
            Listo
          </button>
        </div>
      </section>
    );
  }

  const inTransit = boarding.departureStatus === "IN_TRANSIT";
  const departedLabel = formatTime(boarding.departedAt);
  const singleCancellableTrip =
    trips.length === 1 && trips[0]!.cancellation.allowed ? trips[0]! : null;

  return (
    <>
      <section
        role="status"
        aria-live="polite"
        aria-label="Tu abordaje"
        className={`rounded-2xl border-2 p-5 ${
          inTransit
            ? "border-brand-accent/30 bg-[#eef7f9] text-[#0b3c5d] shadow-[0_2px_12px_rgb(11_94_112/0.10)]"
            : "border-success-ink/25 bg-success-bg text-success-ink shadow-[0_2px_12px_rgb(30_77_46/0.10)]"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold tracking-wider uppercase">
            {inTransit ? (
              <>
                <Navigation className="size-4 shrink-0" aria-hidden="true" />
                En camino a {boarding.destinationDockName}
              </>
            ) : (
              <>
                <CircleCheck className="size-4 shrink-0" aria-hidden="true" />
                Ya abordaste
              </>
            )}
          </span>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
              inTransit ? "bg-brand-accent/15 text-[#0b3c5d]" : "bg-success-ink/12 text-success-ink"
            }`}
          >
            {STATUS_LABELS[boarding.departureStatus]}
          </span>
        </div>

        <p
          className={`font-heading mt-2 leading-tight font-bold tracking-[-0.02em] tabular-nums ${
            isMulti ? "text-2xl" : "text-4xl leading-none"
          }`}
        >
          {isMulti ? multiSeatsSummary : `Lugar ${boarding.seatNumber}`}
        </p>

        <div
          className={`mt-3 flex flex-col gap-1 border-t pt-3 ${
            inTransit ? "border-brand-accent/20" : "border-success-ink/15"
          }`}
        >
          <p className="flex items-center gap-1.5 text-sm font-bold">
            <Ship className="size-4 shrink-0" aria-hidden="true" />
            <span>
              {boarding.vesselName}: {boarding.originDockName} → {boarding.destinationDockName}
            </span>
          </p>
          <p className="text-xs tabular-nums opacity-85">
            {inTransit && departedLabel
              ? `Salió ${departedLabel}`
              : STATUS_LABELS[boarding.departureStatus]}{" "}
            · Pagaste {currency.format(displayTotalCents / 100)}
            {(() => {
              const labels = (boarding.tickets ?? [])
                .map((t) => t.vehicleLabel)
                .filter((v): v is string => Boolean(v));
              if (labels.length > 1) return ` · ${labels.join(", ")}`;
              if (boarding.vehiclePlate) return ` · Vehículo ${boarding.vehiclePlate}`;
              if (boarding.vehicleTypeName) return ` · ${boarding.vehicleTypeName}`;
              return "";
            })()}
          </p>
        </div>

        {singleCancellableTrip && (
          <div className="mt-3">
            <button
              type="button"
              onClick={() => setCancelTarget(singleCancellableTrip)}
              className="border-danger-ink/40 text-danger-ink hover:bg-danger-bg focus-visible:ring-danger-ink/30 inline-flex min-h-11 cursor-pointer touch-manipulation items-center justify-center rounded-xl border bg-white px-4 text-sm font-bold outline-none focus-visible:ring-4"
            >
              Cancelar boletos
            </button>
          </div>
        )}
      </section>
      {cancelDialog}
    </>
  );
}
