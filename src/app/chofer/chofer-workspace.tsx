"use client";

import {
  AlertCircle,
  ArrowLeftRight,
  Car,
  Check,
  ChevronDown,
  Clock,
  History,
  Hourglass,
  LoaderCircle,
  MapPin,
  Play,
  Ship,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";

import type {
  DriverDockStatusView,
  DriverTodayTripsView,
  DriverVesselView,
} from "@/application/trips/driver-views";
import { VesselIcon } from "@/components/fleet/vessel-icon";
import { LogoutButton } from "@/components/logout-button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { VesselStatus } from "@/domain/fleet/vessel";
import { formatTripTimer } from "@/domain/trips/trip-rules";

import {
  cancelQueueExitRequestAction,
  cancelSeatReleaseRequestAction,
  cancelTripStartRequestAction,
  declareDockAction,
  releaseVesselAction,
  requestQueueExitAction,
  requestSeatReleaseAction,
  requestTripStartAction,
  takeVesselAction,
  type FinishedTripSummary,
} from "./actions";
import { ActiveTripView } from "./active-trip-view";

const POLL_MS = 10_000;

const VESSEL_STATUS_BADGE: Record<
  Exclude<VesselStatus, "ACTIVE">,
  { label: string; cls: string }
> = {
  MAINTENANCE: { label: "En mantenimiento", cls: "bg-warning-bg text-warning-ink" },
  SEIZED: { label: "Embargada", cls: "bg-danger-bg text-danger-ink" },
  OUT_OF_SERVICE: { label: "Fuera de servicio", cls: "bg-surface text-ink-muted" },
};

function resolveBadge(vessel: DriverVesselView): { label: string; cls: string } {
  if (vessel.status !== "ACTIVE") {
    return VESSEL_STATUS_BADGE[vessel.status];
  }
  const dep = vessel.departure;
  if (!dep) {
    return { label: "Sin muelle", cls: "bg-surface text-ink-muted" };
  }
  if (dep.status === "QUEUED" && dep.arrivalConfirmedAtIso === null) {
    return { label: "Por confirmar llegada", cls: "bg-warning-bg text-warning-ink" };
  }
  if (dep.status === "QUEUED" && dep.queueExitRequestedAtIso !== null) {
    return { label: "Salida de fila solicitada", cls: "bg-warning-bg text-warning-ink" };
  }
  if (
    (dep.status === "BOARDING" || dep.status === "BOARDING_CLOSED") &&
    dep.startRequestedAtIso !== null
  ) {
    return { label: "Salida solicitada", cls: "bg-warning-bg text-warning-ink" };
  }
  switch (dep.status) {
    case "BOARDING":
      return { label: "Abordando", cls: "bg-success-bg text-success-ink" };
    case "BOARDING_CLOSED":
      return { label: "Abordaje cerrado", cls: "bg-warning-bg text-warning-ink" };
    case "IN_TRANSIT":
      return { label: "En tránsito", cls: "bg-brand-accent text-white" };
    case "QUEUED":
      return { label: "En fila", cls: "bg-sky-100 text-brand" };
    default:
      return { label: "Sin muelle", cls: "bg-surface text-ink-muted" };
  }
}

interface ChoferWorkspaceProps {
  driverName: string;
  initialVessels: DriverVesselView[];
  initialTodayTrips: DriverTodayTripsView;
  initialDocks: DriverDockStatusView[];
  crossingMinutes: number;
  maxTripMinutes: number;
  serverNowIso: string;
}

export function ChoferWorkspace({
  driverName,
  initialVessels,
  initialTodayTrips,
  initialDocks,
  crossingMinutes,
  maxTripMinutes,
  serverNowIso,
}: ChoferWorkspaceProps) {
  const router = useRouter();
  const [vessels, setVessels] = useState<DriverVesselView[]>(initialVessels);
  const [todayTrips, setTodayTrips] = useState<DriverTodayTripsView>(initialTodayTrips);
  const [docks, setDocks] = useState<DriverDockStatusView[]>(initialDocks);
  const [finishedSummary, setFinishedSummary] = useState<FinishedTripSummary | null>(null);
  const [busyVesselId, setBusyVesselId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<{ vesselId: string; message: string } | null>(
    null,
  );
  const [pendingAction, startActionTransition] = useTransition();

  // ConfirmDialog para "Solicitar salir de la fila" (fila confirmada).
  const [queueExitConfirm, setQueueExitConfirm] = useState<{
    vesselId: string;
    departureId: string;
    dockName: string;
  } | null>(null);

  // ConfirmDialog para cambiar o dejar de usar una embarcación que está en fila sin confirmar.
  const [switchVesselConfirm, setSwitchVesselConfirm] = useState<{
    action: "use" | "release";
    targetVesselId?: string;
    currentDockName: string;
  } | null>(null);

  const inTransitVessel = vessels.find((v) => v.canFinish && v.departure !== null) ?? null;
  const currentInUseVessel = vessels.find((v) => v.inUseByMe) ?? null;

  const refreshFromServer = useCallback(async () => {
    try {
      const response = await fetch("/api/chofer/embarcaciones", { cache: "no-store" });
      if (!response.ok) return;
      const body = (await response.json()) as {
        vessels: DriverVesselView[];
        todayTrips: DriverTodayTripsView;
        docks?: DriverDockStatusView[];
      };
      setVessels(body.vessels);
      setTodayTrips(body.todayTrips);
      if (body.docks) setDocks(body.docks);
    } catch {
      // Sin red: se conserva el último estado conocido sin interrumpir al chofer.
    }
  }, []);

  // Actualización periódica ligera cada 10 s mientras está en "Mis embarcaciones" y visible.
  useEffect(() => {
    if (inTransitVessel || finishedSummary) return;

    const tick = () => {
      if (document.visibilityState === "visible") void refreshFromServer();
    };
    const intervalId = setInterval(tick, POLL_MS);
    const onVisibility = () => {
      if (document.visibilityState === "visible") void refreshFromServer();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [inTransitVessel, finishedSummary, refreshFromServer]);

  function handleUseVessel(vesselId: string) {
    setActionError(null);
    setBusyVesselId(vesselId);
    startActionTransition(async () => {
      const result = await takeVesselAction(vesselId);
      setBusyVesselId(null);
      if (!result.ok) {
        setActionError({ vesselId, message: result.message });
        return;
      }
      await refreshFromServer();
      router.refresh();
    });
  }

  function handleReleaseVessel(vesselId: string) {
    setActionError(null);
    setBusyVesselId(vesselId);
    startActionTransition(async () => {
      const result = await releaseVesselAction();
      setBusyVesselId(null);
      if (!result.ok) {
        setActionError({ vesselId, message: result.message });
        return;
      }
      await refreshFromServer();
      router.refresh();
    });
  }

  function requestUseVessel(vessel: DriverVesselView) {
    if (
      currentInUseVessel &&
      currentInUseVessel.vesselId !== vessel.vesselId &&
      currentInUseVessel.departure?.status === "QUEUED" &&
      currentInUseVessel.departure.arrivalConfirmedAtIso === null
    ) {
      setSwitchVesselConfirm({
        action: "use",
        targetVesselId: vessel.vesselId,
        currentDockName: currentInUseVessel.departure.originDockName,
      });
      return;
    }
    handleUseVessel(vessel.vesselId);
  }

  function requestReleaseVessel(vessel: DriverVesselView) {
    if (vessel.departure?.status === "QUEUED") {
      setSwitchVesselConfirm({
        action: "release",
        targetVesselId: vessel.vesselId,
        currentDockName: vessel.departure.originDockName,
      });
      return;
    }
    handleReleaseVessel(vessel.vesselId);
  }

  function handleDeclareDock(vesselId: string, dockId: string) {
    setActionError(null);
    setBusyVesselId(vesselId);
    startActionTransition(async () => {
      const result = await declareDockAction(vesselId, dockId);
      setBusyVesselId(null);
      if (!result.ok) {
        setActionError({ vesselId, message: result.message });
        return;
      }
      await refreshFromServer();
      router.refresh();
    });
  }

  function handleRequestStart(vessel: DriverVesselView) {
    const dep = vessel.departure;
    if (!dep) return;

    if (vessel.availableSeats !== null && vessel.availableSeats > 0) {
      const seatsText =
        vessel.availableSeats === 1 ? "1 lugar libre" : `${vessel.availableSeats} lugares libres`;
      const confirmed = window.confirm(
        `Todavía queda${vessel.availableSeats === 1 ? "" : "n"} ${seatsText} (${dep.occupiedSeats} de ${dep.passengerCapacity} a bordo). ¿Solicitar salida al administrador?`,
      );
      if (!confirmed) return;
    }

    setActionError(null);
    setBusyVesselId(vessel.vesselId);
    startActionTransition(async () => {
      const result = await requestTripStartAction(dep.id);
      setBusyVesselId(null);
      if (!result.ok) {
        setActionError({ vesselId: vessel.vesselId, message: result.message });
        return;
      }
      await refreshFromServer();
      router.refresh();
    });
  }

  function handleCancelStartRequest(vessel: DriverVesselView) {
    const dep = vessel.departure;
    if (!dep) return;

    setActionError(null);
    setBusyVesselId(vessel.vesselId);
    startActionTransition(async () => {
      const result = await cancelTripStartRequestAction(dep.id);
      setBusyVesselId(null);
      if (!result.ok) {
        setActionError({ vesselId: vessel.vesselId, message: result.message });
        return;
      }
      await refreshFromServer();
      router.refresh();
    });
  }

  function handleRequestSeatRelease(vessel: DriverVesselView) {
    const dep = vessel.departure;
    if (!dep) return;

    setActionError(null);
    setBusyVesselId(vessel.vesselId);
    startActionTransition(async () => {
      const result = await requestSeatReleaseAction(dep.id);
      setBusyVesselId(null);
      if (!result.ok) {
        setActionError({ vesselId: vessel.vesselId, message: result.message });
        return;
      }
      await refreshFromServer();
      router.refresh();
    });
  }

  function handleCancelSeatRelease(vessel: DriverVesselView) {
    const dep = vessel.departure;
    if (!dep) return;

    setActionError(null);
    setBusyVesselId(vessel.vesselId);
    startActionTransition(async () => {
      const result = await cancelSeatReleaseRequestAction(dep.id);
      setBusyVesselId(null);
      if (!result.ok) {
        setActionError({ vesselId: vessel.vesselId, message: result.message });
        return;
      }
      await refreshFromServer();
      router.refresh();
    });
  }

  function handleRequestQueueExit(vesselId: string, departureId: string) {
    setActionError(null);
    setBusyVesselId(vesselId);
    startActionTransition(async () => {
      const result = await requestQueueExitAction(departureId);
      setBusyVesselId(null);
      if (!result.ok) {
        setActionError({ vesselId, message: result.message });
        return;
      }
      await refreshFromServer();
      router.refresh();
    });
  }

  function handleCancelQueueExit(vessel: DriverVesselView) {
    const dep = vessel.departure;
    if (!dep) return;

    setActionError(null);
    setBusyVesselId(vessel.vesselId);
    startActionTransition(async () => {
      const result = await cancelQueueExitRequestAction(dep.id);
      setBusyVesselId(null);
      if (!result.ok) {
        setActionError({ vesselId: vessel.vesselId, message: result.message });
        return;
      }
      await refreshFromServer();
      router.refresh();
    });
  }

  function handleTripFinished(summary: FinishedTripSummary) {
    setFinishedSummary(summary);
    void refreshFromServer();
    router.refresh();
  }

  function handleBackToVessels() {
    setFinishedSummary(null);
    void refreshFromServer();
    router.refresh();
  }

  // 1) Vista "Viaje terminado"
  if (finishedSummary) {
    const returnRoute = `${finishedSummary.returnOriginDockName} → ${finishedSummary.returnDestinationDockName}`;
    const returnDetail = `${finishedSummary.vesselName} quedó «Por confirmar llegada» en el Muelle ${finishedSummary.returnOriginDockName}. El administrador de ese muelle confirmará tu llegada para pasar a la fila o abrir abordaje.`;

    return (
      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-5 px-4 pt-[max(env(safe-area-inset-top),1.5rem)] pb-[max(env(safe-area-inset-bottom),1.5rem)]">
        <div className="boarded-enter flex flex-col items-center gap-3 pt-6 text-center">
          <div className="flex size-[72px] items-center justify-center rounded-full bg-[#1e6b3a] text-white shadow-[0_6px_18px_rgb(30_107_58/0.28)]">
            <Check className="size-10 stroke-[2.6]" aria-hidden="true" />
          </div>
          <h1 className="font-heading text-ink text-[26px] leading-tight font-bold tracking-[-0.02em]">
            Viaje terminado
          </h1>
          <p className="text-ink-muted text-[15px] tabular-nums">
            Duración {formatTripTimer(finishedSummary.durationSeconds)} ·{" "}
            {finishedSummary.occupiedSeats}{" "}
            {finishedSummary.occupiedSeats === 1 ? "pasajero" : "pasajeros"} · ubicación ya no se
            comparte
          </p>
        </div>

        <section
          aria-label="Salida de regreso"
          className="border-brand-accent rounded-[18px] border-2 bg-white p-5 shadow-xs"
        >
          <p className="font-heading text-ink text-[17px] font-bold">
            Por confirmar llegada en {finishedSummary.returnOriginDockName}
          </p>
          <p className="bg-surface text-brand mt-2 inline-flex rounded-lg px-2.5 py-1 text-sm font-bold">
            {returnRoute}
          </p>
          <p className="text-ink-muted mt-2 text-[15px] leading-relaxed">{returnDetail}</p>
        </section>

        <div className="mt-auto pt-3">
          <button
            type="button"
            onClick={handleBackToVessels}
            className="pressable bg-brand hover:bg-brand-hover focus-visible:ring-brand-accent/40 flex min-h-[64px] w-full cursor-pointer touch-manipulation items-center justify-center rounded-2xl px-5 text-lg font-bold text-white shadow-xs outline-none focus-visible:ring-4"
          >
            Ir a mis embarcaciones
          </button>
        </div>
      </main>
    );
  }

  // 2) Vista "Viaje en tránsito"
  if (inTransitVessel) {
    return (
      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col px-4 pt-[max(env(safe-area-inset-top),1.25rem)] pb-[max(env(safe-area-inset-bottom),1.5rem)]">
        <ActiveTripView
          vessel={inTransitVessel}
          crossingMinutes={crossingMinutes}
          maxTripMinutes={maxTripMinutes}
          serverNowIso={serverNowIso}
          onFinished={handleTripFinished}
        />
      </main>
    );
  }

  // 3) Vista "Mis embarcaciones"
  const dockById = new Map(docks.map((d) => [d.id, d]));

  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-4 px-4 pt-[max(env(safe-area-inset-top),1.25rem)] pb-[max(env(safe-area-inset-bottom),1.5rem)]">
      <header className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-ink-muted truncate text-sm">Hola, {driverName} · Chofer</p>
          <h1 className="font-heading text-brand text-2xl leading-tight font-bold tracking-[-0.02em]">
            Mis embarcaciones
          </h1>
        </div>
        <LogoutButton variant="chofer" />
      </header>

      {vessels.length === 0 ? (
        <section
          aria-label="Sin embarcaciones asignadas"
          className="border-line flex flex-col items-center gap-2 rounded-[20px] border bg-white p-6 text-center"
        >
          <Ship className="text-ink-muted size-8" aria-hidden="true" />
          <p className="font-heading text-ink text-base font-bold">
            No tienes embarcaciones asignadas
          </p>
          <p className="text-ink-muted text-sm">
            Pide al superadministrador que te asigne una embarcación activa.
          </p>
        </section>
      ) : (
        <div className="flex flex-col gap-4">
          {vessels.map((vessel) => {
            const badge = resolveBadge(vessel);
            const dep = vessel.departure;
            const originDockStatus = dep?.originDockId
              ? (dockById.get(dep.originDockId) ?? null)
              : null;
            const originClosed = originDockStatus !== null && !originDockStatus.open;
            const otherDock = dep?.originDockId
              ? (docks.find((d) => d.id !== dep.originDockId) ?? null)
              : null;
            const isHighlighted =
              vessel.inUseByMe || vessel.canRequestStart || vessel.hasPendingStartRequest;
            const isInConfirmedQueue =
              dep?.status === "QUEUED" && dep.arrivalConfirmedAtIso !== null;
            const canReleaseNow =
              vessel.inUseByMe &&
              !isInConfirmedQueue &&
              (!dep ||
                (dep.status !== "BOARDING" &&
                  dep.status !== "BOARDING_CLOSED" &&
                  dep.status !== "IN_TRANSIT"));
            const occupancyPct =
              dep && dep.passengerCapacity > 0
                ? Math.min(100, Math.round((dep.occupiedSeats / dep.passengerCapacity) * 100))
                : 0;
            const isBusy = pendingAction && busyVesselId === vessel.vesselId;
            const vesselError =
              actionError && actionError.vesselId === vessel.vesselId ? actionError.message : null;
            const kindPlural = vessel.kind === "FERRY" ? "transbordadores" : "lanchas";

            return (
              <section
                key={vessel.vesselId}
                aria-label={vessel.name}
                className={`flex flex-col gap-3.5 rounded-[20px] bg-white p-[18px] shadow-2xs ${
                  isHighlighted ? "border-brand-accent border-2" : "border-line border"
                }`}
              >
                {/* Encabezado de la embarcación */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <VesselIcon kind={vessel.kind} color={vessel.color} size="md" variant="badge" />
                    <div className="min-w-0">
                      <h2 className="font-heading text-ink truncate text-lg leading-snug font-bold">
                        {vessel.name}
                      </h2>
                      <p className="text-ink-muted text-sm">
                        {vessel.color ? `${vessel.color} · ` : ""}capacidad{" "}
                        {vessel.passengerCapacity}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    {vessel.inUseByMe ? (
                      <span className="bg-brand rounded-full px-2.5 py-1 text-xs font-bold text-white">
                        En uso
                      </span>
                    ) : null}
                    <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${badge.cls}`}>
                      {badge.label}
                    </span>
                  </div>
                </div>

                {/* Aviso de muelle cerrado cuando aplica */}
                {vessel.inUseByMe && originClosed && dep && dep.status !== "IN_TRANSIT" && (
                  <p
                    role="status"
                    className="bg-warning-bg text-warning-ink flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-sm font-bold"
                  >
                    <Clock className="size-4 shrink-0" aria-hidden="true" />
                    <span>
                      Muelle cerrado
                      {originDockStatus.opensAtLabel
                        ? ` · abre ${originDockStatus.opensAtLabel}`
                        : ""}
                    </span>
                  </p>
                )}

                {/* 1) Embarcación inactiva */}
                {vessel.status !== "ACTIVE" ? (
                  <p className="text-ink-muted text-sm leading-relaxed">
                    No puede operar hasta que el superadministrador la marque como Activa.
                  </p>
                ) : !vessel.inUseByMe ? (
                  /* 1b) Embarcación activa pero NO en uso por este chofer */
                  vessel.inUseByOtherName ? (
                    <button
                      type="button"
                      disabled
                      className="border-line bg-surface text-ink-muted flex min-h-[64px] w-full cursor-not-allowed items-center justify-center rounded-2xl border px-5 text-base font-bold opacity-80"
                    >
                      En uso por {vessel.inUseByOtherName}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={pendingAction}
                      aria-busy={isBusy}
                      onClick={() => requestUseVessel(vessel)}
                      className="pressable bg-brand hover:bg-brand-hover focus-visible:ring-brand-accent/40 flex min-h-[64px] w-full cursor-pointer touch-manipulation items-center justify-center gap-2.5 rounded-2xl px-5 text-lg font-bold text-white shadow-xs outline-none focus-visible:ring-4 disabled:opacity-60"
                    >
                      {isBusy ? (
                        <LoaderCircle className="size-5 shrink-0 animate-spin" aria-hidden="true" />
                      ) : (
                        <Ship className="size-5 shrink-0" aria-hidden="true" />
                      )}
                      Usar esta embarcación
                    </button>
                  )
                ) : !dep ? (
                  /* 2) Sin muelle: declarar en qué muelle está */
                  <div className="space-y-3">
                    {vessel.lastCancelledDeparture && (
                      <div
                        role="status"
                        className="bg-warning-bg text-warning-ink flex items-start gap-2.5 rounded-xl border border-amber-300 px-3.5 py-3 text-sm font-semibold"
                      >
                        <AlertCircle className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
                        <p>
                          Tu salida desde{" "}
                          <strong>{vessel.lastCancelledDeparture.originDockName}</strong> fue
                          cancelada: {vessel.lastCancelledDeparture.cancelReason}. Declara en qué
                          muelle estás para volver a la fila.
                        </p>
                      </div>
                    )}
                    <p className="font-heading text-ink text-base font-bold">
                      ¿En qué muelle estás?
                    </p>
                    <div className="grid gap-2.5">
                      {docks.map((dock) => (
                        <button
                          key={dock.id}
                          type="button"
                          disabled={pendingAction}
                          aria-busy={isBusy}
                          onClick={() => handleDeclareDock(vessel.vesselId, dock.id)}
                          className="pressable bg-brand hover:bg-brand-hover focus-visible:ring-brand-accent/40 flex min-h-[64px] w-full cursor-pointer touch-manipulation items-center justify-center gap-2.5 rounded-2xl px-5 text-lg font-bold text-white shadow-xs outline-none focus-visible:ring-4 disabled:opacity-60"
                        >
                          {isBusy ? (
                            <LoaderCircle
                              className="size-5 shrink-0 animate-spin"
                              aria-hidden="true"
                            />
                          ) : (
                            <MapPin className="size-5 shrink-0" aria-hidden="true" />
                          )}
                          Estoy en {dock.name}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : dep.status === "QUEUED" && dep.arrivalConfirmedAtIso === null ? (
                  /* 3) Por confirmar llegada */
                  <div className="space-y-3">
                    <div className="bg-warning-bg/70 text-warning-ink flex items-start gap-2.5 rounded-xl border border-amber-300 px-3.5 py-3 text-sm font-semibold">
                      <Hourglass className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
                      <p>
                        Esperando que el admin de <strong>{dep.originDockName}</strong> confirme que
                        estás aquí.
                      </p>
                    </div>
                    {otherDock && (
                      <div className="text-center">
                        <button
                          type="button"
                          disabled={pendingAction}
                          onClick={() => handleDeclareDock(vessel.vesselId, otherDock.id)}
                          className="text-brand-accent hover:text-brand inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-sm font-bold underline disabled:opacity-50"
                        >
                          <ArrowLeftRight className="size-4" aria-hidden="true" />
                          Me equivoqué de muelle (estoy en {otherDock.name})
                        </button>
                      </div>
                    )}
                  </div>
                ) : dep.status === "QUEUED" ? (
                  /* 4) En fila confirmada */
                  <div className="space-y-3">
                    <div className="bg-surface flex items-center justify-between gap-3 rounded-xl px-3.5 py-3 text-sm">
                      <div className="min-w-0">
                        <p className="text-ink font-bold">
                          Muelle {dep.originDockName} → {dep.destinationDockName}
                        </p>
                        <p className="text-ink-muted text-xs">
                          {dep.queuePosition !== null && dep.queueTotal !== null
                            ? `En fila (${dep.queuePosition} de ${dep.queueTotal} ${kindPlural})`
                            : "Esperando turno para comenzar abordaje"}
                        </p>
                      </div>
                      {dep.queuePosition !== null && (
                        <span className="bg-brand shrink-0 rounded-xl px-3 py-1.5 text-sm font-bold text-white tabular-nums">
                          Fila #{dep.queuePosition}
                        </span>
                      )}
                    </div>

                    {dep.lastQueueExitRejectionReason && !vessel.hasPendingQueueExit && (
                      <div
                        role="status"
                        className="bg-warning-bg text-warning-ink flex items-start gap-2.5 rounded-xl border border-amber-300 px-3.5 py-3 text-sm font-semibold"
                      >
                        <AlertCircle className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
                        <p>
                          Solicitud de salir de la fila rechazada:{" "}
                          {dep.lastQueueExitRejectionReason}
                        </p>
                      </div>
                    )}

                    {vessel.hasPendingQueueExit ? (
                      <div className="space-y-3 pt-0.5">
                        <div
                          role="status"
                          className="bg-warning-bg text-warning-ink flex items-center gap-2.5 rounded-xl border border-amber-300 px-3.5 py-3 text-sm font-bold"
                        >
                          <Hourglass className="size-5 shrink-0" aria-hidden="true" />
                          <span>Esperando que el administrador confirme tu salida de la fila</span>
                        </div>
                        <button
                          type="button"
                          disabled={pendingAction}
                          onClick={() => handleCancelQueueExit(vessel)}
                          className="border-line-strong text-ink hover:bg-surface inline-flex min-h-[64px] w-full cursor-pointer touch-manipulation items-center justify-center gap-2 rounded-2xl border bg-white px-5 text-base font-bold disabled:opacity-50"
                        >
                          <X className="size-5" aria-hidden="true" />
                          Cancelar solicitud
                        </button>
                      </div>
                    ) : (
                      vessel.canRequestQueueExit && (
                        <button
                          type="button"
                          disabled={pendingAction}
                          aria-busy={isBusy}
                          onClick={() =>
                            setQueueExitConfirm({
                              vesselId: vessel.vesselId,
                              departureId: dep.id,
                              dockName: dep.originDockName,
                            })
                          }
                          className="border-line-strong text-ink hover:bg-surface inline-flex min-h-[64px] w-full cursor-pointer touch-manipulation items-center justify-center gap-2 rounded-2xl border bg-white px-5 text-base font-bold disabled:opacity-50"
                        >
                          {isBusy ? (
                            <LoaderCircle
                              className="size-5 shrink-0 animate-spin"
                              aria-hidden="true"
                            />
                          ) : null}
                          Solicitar salir de la fila
                        </button>
                      )
                    )}
                  </div>
                ) : dep.status === "BOARDING" || dep.status === "BOARDING_CLOSED" ? (
                  /* 5) Abordando o Salida solicitada */
                  <>
                    {/* Muelle y Destino */}
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="bg-surface rounded-xl px-3 py-2.5">
                        <p className="text-ink-muted text-xs font-medium">Muelle</p>
                        <p className="text-ink truncate text-base font-bold">
                          {dep.originDockName}
                        </p>
                      </div>
                      <div className="bg-surface rounded-xl px-3 py-2.5">
                        <p className="text-ink-muted text-xs font-medium">Destino</p>
                        <p className="text-ink truncate text-base font-bold">
                          {dep.destinationDockName}
                        </p>
                      </div>
                    </div>

                    {/* Ocupación de pasajeros */}
                    <div className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2 text-[15px]">
                        <span className="text-ink-muted">Pasajeros a bordo</span>
                        <span className="text-ink font-bold tabular-nums">
                          {dep.occupiedSeats} / {dep.passengerCapacity}
                        </span>
                      </div>
                      <div
                        role="progressbar"
                        aria-valuenow={dep.occupiedSeats}
                        aria-valuemin={0}
                        aria-valuemax={dep.passengerCapacity}
                        aria-label={`Pasajeros a bordo en ${vessel.name}`}
                        className="h-2.5 w-full overflow-hidden rounded-full bg-[#e4ebf0]"
                      >
                        <div
                          className="bg-brand-accent h-full rounded-full transition-[width] duration-300"
                          style={{ width: `${occupancyPct}%` }}
                        />
                      </div>
                    </div>

                    {/* Vehículos a bordo (transbordador) */}
                    {vessel.kind === "FERRY" && dep.vehicleCapacities.length > 0 && (
                      <div className="bg-surface flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl px-3 py-2 text-xs">
                        <span className="text-ink-muted inline-flex items-center gap-1 font-bold">
                          <Car className="size-3.5 shrink-0" aria-hidden="true" />
                          Vehículos:
                        </span>
                        {dep.vehicleCapacities.map((vc) => (
                          <span key={vc.space} className="text-ink font-semibold tabular-nums">
                            {vc.label} {vc.occupied}/{vc.capacity}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Motivo de rechazo previo del admin, si existió */}
                    {dep.lastStartRejectionReason && !vessel.hasPendingStartRequest && (
                      <div
                        role="alert"
                        className="bg-danger-bg text-danger-ink flex items-start gap-2.5 rounded-xl border border-[#a32020]/30 px-3.5 py-3 text-sm font-semibold"
                      >
                        <AlertCircle className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
                        <p>Solicitud rechazada por el admin: {dep.lastStartRejectionReason}</p>
                      </div>
                    )}

                    {/* Aviso de asiento libre (solo lancha en BOARDING_CLOSED con lugares libres) */}
                    {dep.lastSeatReleaseRejectionReason && !vessel.hasPendingSeatRelease && (
                      <div
                        role="status"
                        className="bg-warning-bg text-warning-ink flex items-start gap-2.5 rounded-xl border border-amber-300 px-3.5 py-3 text-sm font-semibold"
                      >
                        <AlertCircle className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
                        <p>
                          Aviso de asiento libre rechazado: {dep.lastSeatReleaseRejectionReason}
                        </p>
                      </div>
                    )}

                    {vessel.hasPendingSeatRelease ? (
                      <div className="space-y-3 pt-0.5">
                        <div
                          role="status"
                          className="bg-warning-bg text-warning-ink flex items-center gap-2.5 rounded-xl border border-amber-300 px-3.5 py-3 text-sm font-bold"
                        >
                          <Hourglass className="size-5 shrink-0" aria-hidden="true" />
                          <span>Esperando que el administrador reabra el abordaje</span>
                        </div>
                        <button
                          type="button"
                          disabled={pendingAction}
                          onClick={() => handleCancelSeatRelease(vessel)}
                          className="border-line-strong text-ink hover:bg-surface inline-flex min-h-[64px] w-full cursor-pointer touch-manipulation items-center justify-center gap-2 rounded-2xl border bg-white px-5 text-base font-bold disabled:opacity-50"
                        >
                          <X className="size-5" aria-hidden="true" />
                          Retirar aviso
                        </button>
                      </div>
                    ) : (
                      vessel.canRequestSeatRelease &&
                      vessel.availableSeats !== null &&
                      vessel.availableSeats > 0 && (
                        <div className="space-y-2 pt-0.5">
                          <p className="text-brand-accent text-center text-sm font-bold tabular-nums">
                            Hay {vessel.availableSeats}{" "}
                            {vessel.availableSeats === 1 ? "lugar libre" : "lugares libres"}
                          </p>
                          <button
                            type="button"
                            disabled={pendingAction}
                            aria-busy={isBusy}
                            onClick={() => handleRequestSeatRelease(vessel)}
                            className="pressable bg-brand-accent hover:bg-brand focus-visible:ring-brand-accent/40 flex min-h-[64px] w-full cursor-pointer touch-manipulation items-center justify-center gap-2.5 rounded-2xl px-5 text-[18px] font-bold text-white shadow-xs outline-none focus-visible:ring-4 disabled:opacity-50"
                          >
                            {isBusy ? (
                              <LoaderCircle
                                className="size-6 shrink-0 animate-spin"
                                aria-hidden="true"
                              />
                            ) : null}
                            {isBusy ? "Enviando…" : "Avisar asiento libre"}
                          </button>
                        </div>
                      )
                    )}

                    {vessel.hasPendingStartRequest ? (
                      <div className="space-y-3 pt-0.5">
                        <div
                          role="status"
                          className="bg-warning-bg text-warning-ink flex items-center gap-2.5 rounded-xl border border-amber-300 px-3.5 py-3 text-sm font-bold"
                        >
                          <Hourglass className="size-5 shrink-0" aria-hidden="true" />
                          <span>Esperando confirmación del admin…</span>
                        </div>
                        <button
                          type="button"
                          disabled={pendingAction}
                          onClick={() => handleCancelStartRequest(vessel)}
                          className="border-line-strong text-ink hover:bg-surface inline-flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border bg-white px-4 text-sm font-bold disabled:opacity-50"
                        >
                          <X className="size-4" aria-hidden="true" />
                          Cancelar solicitud
                        </button>
                      </div>
                    ) : (
                      vessel.canRequestStart && (
                        <div className="space-y-2 pt-0.5">
                          <button
                            type="button"
                            onClick={() => handleRequestStart(vessel)}
                            disabled={pendingAction || originClosed}
                            aria-busy={isBusy}
                            className="pressable bg-brand hover:bg-brand-hover focus-visible:ring-brand-accent/40 flex min-h-[64px] w-full cursor-pointer touch-manipulation items-center justify-center gap-2.5 rounded-2xl px-5 text-[19px] font-bold text-white shadow-[0_4px_14px_rgb(11_60_93/0.22)] outline-none focus-visible:ring-4 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {isBusy ? (
                              <LoaderCircle
                                className="size-6 shrink-0 animate-spin"
                                aria-hidden="true"
                              />
                            ) : (
                              <Play className="size-5 shrink-0 fill-current" aria-hidden="true" />
                            )}
                            {isBusy ? "Enviando…" : "Solicitar salida"}
                          </button>
                          <p className="text-ink-muted text-center text-[13px] leading-snug">
                            Cuando el administrador confirme tu salida comenzará el viaje y se
                            compartirá tu ubicación.
                          </p>
                        </div>
                      )
                    )}
                  </>
                ) : null}

                {vessel.inUseByMe && vessel.status === "ACTIVE" && !isInConfirmedQueue && (
                  <div className="border-line border-t pt-3">
                    <button
                      type="button"
                      disabled={pendingAction || !canReleaseNow}
                      onClick={() => requestReleaseVessel(vessel)}
                      className="border-line-strong text-ink hover:bg-surface inline-flex min-h-[64px] w-full cursor-pointer touch-manipulation items-center justify-center rounded-2xl border bg-white px-5 text-base font-bold disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Dejar de usar
                    </button>
                  </div>
                )}

                {vesselError && (
                  <p
                    role="alert"
                    className="bg-danger-bg text-danger-ink rounded-xl p-3 text-sm font-bold"
                  >
                    {vesselError}
                  </p>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Historial del día del chofer ("Mis viajes de hoy") */}
      <details
        open={todayTrips.totalTrips > 0}
        className="border-line group rounded-[20px] border bg-white shadow-2xs"
      >
        <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-[18px] py-3.5 select-none [&::-webkit-details-marker]:hidden">
          <span className="font-heading text-ink flex items-center gap-2 text-base font-bold">
            <History className="text-brand-accent size-5 shrink-0" aria-hidden="true" />
            Mis viajes de hoy
            <span className="bg-surface text-brand rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums">
              {todayTrips.totalTrips}
            </span>
          </span>
          <span className="text-ink-muted flex items-center gap-1.5 text-xs font-semibold tabular-nums">
            {todayTrips.totalTrips > 0 && (
              <span>
                {todayTrips.totalPassengers}{" "}
                {todayTrips.totalPassengers === 1 ? "pasajero" : "pasajeros"}
              </span>
            )}
            <ChevronDown
              className="size-4 shrink-0 transition-transform duration-200 group-open:rotate-180"
              aria-hidden="true"
            />
          </span>
        </summary>

        <div className="border-line border-t px-[18px] py-3.5">
          {todayTrips.trips.length === 0 ? (
            <p className="text-ink-muted text-sm">Aún no has completado viajes hoy.</p>
          ) : (
            <ul className="divide-line divide-y">
              {todayTrips.trips.map((trip) => (
                <li
                  key={trip.id}
                  className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-ink truncate text-sm font-bold">
                      {trip.originDockName} → {trip.destinationDockName}
                    </p>
                    <p className="text-ink-muted flex flex-wrap items-center gap-x-2 text-xs tabular-nums">
                      <span>{trip.vesselName}</span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="size-3 shrink-0" aria-hidden="true" />
                        {trip.departedTimeLabel} – {trip.arrivedTimeLabel}
                      </span>
                    </p>
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <p className="text-brand text-sm font-bold">{trip.durationLabel}</p>
                    <p className="text-ink-muted text-xs">
                      {trip.occupiedSeats} {trip.occupiedSeats === 1 ? "pasajero" : "pasajeros"}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </details>

      {/* Aviso inferior sobre GPS y datos */}
      <aside
        aria-label="Requisitos de ubicación"
        className="text-ink mt-auto flex items-start gap-2.5 rounded-[14px] bg-[#e4ebf0] px-3.5 py-3 text-sm leading-snug"
      >
        <MapPin className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
        <p>
          Para compartir tu ubicación necesitas GPS y datos activos. Permite el acceso a la
          ubicación cuando la app lo pida.
        </p>
      </aside>

      <ConfirmDialog
        open={queueExitConfirm !== null}
        title="¿Solicitar salir de la fila?"
        description={
          queueExitConfirm
            ? `Se enviará una solicitud al administrador de ${queueExitConfirm.dockName} para salir de la fila. Cuando la confirme, podrás cambiar de muelle o dejar de usar esta embarcación.`
            : ""
        }
        confirmLabel="Sí, solicitar salir"
        tone="danger"
        pending={pendingAction}
        onConfirm={() => {
          if (!queueExitConfirm) return;
          const { vesselId, departureId } = queueExitConfirm;
          setQueueExitConfirm(null);
          handleRequestQueueExit(vesselId, departureId);
        }}
        onCancel={() => setQueueExitConfirm(null)}
      />
      <ConfirmDialog
        open={switchVesselConfirm !== null}
        title={
          switchVesselConfirm?.action === "release"
            ? "¿Dejar de usar esta embarcación?"
            : "¿Cambiar de embarcación?"
        }
        description={
          switchVesselConfirm
            ? switchVesselConfirm.action === "release"
              ? `Saldrás de la fila de ${switchVesselConfirm.currentDockName}. ¿Dejar de usar esta embarcación?`
              : `Saldrás de la fila de ${switchVesselConfirm.currentDockName}. ¿Cambiar de embarcación?`
            : ""
        }
        confirmLabel={
          switchVesselConfirm?.action === "release"
            ? "Sí, dejar de usar"
            : "Sí, cambiar de embarcación"
        }
        tone="danger"
        pending={pendingAction}
        onConfirm={() => {
          if (!switchVesselConfirm) return;
          const { action, targetVesselId } = switchVesselConfirm;
          setSwitchVesselConfirm(null);
          if (action === "release" && targetVesselId) {
            handleReleaseVessel(targetVesselId);
          } else if (action === "use" && targetVesselId) {
            handleUseVessel(targetVesselId);
          }
        }}
        onCancel={() => setSwitchVesselConfirm(null)}
      />
    </main>
  );
}
