"use client";

import { Check, CircleCheck, User, WifiOff } from "lucide-react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { useCallback, useEffect, useRef, useState } from "react";

import type {
  PassengerBoardingView,
  PassengerTripSummary,
} from "@/application/boarding/boarding-queries";
import { SkeletonQr } from "@/components/ui/skeleton";
import { VehicleIcon } from "@/components/vehicles/vehicle-icon";
import { formatSeatList } from "@/domain/boarding/boarding";
import { buildQrPayload, timeStepAt } from "@/domain/qr/qr-payload";
import { passengerBoardingPollMs } from "@/domain/boarding/passenger-trip-status";
import { vehicleKindFromTypeName } from "@/domain/vehicles/vehicle-appearance";
import { bodyStyleFor } from "@/domain/vehicles/vehicle-catalog";
import { codeForTimeStep } from "@/infrastructure/qr/totp";
import { dismissFinishedBoardingId, getDismissedFinishedBoardingId } from "@/lib/offline-storage";
import {
  deleteStoredQrCredential,
  getStoredQrCredential,
  getStoredQrMeta,
  getStoredQrPrefs,
  setStoredQrCredential,
  setStoredQrMeta,
  setStoredQrPrefs,
  type PassengerCategory,
  type StoredQrCredential,
  type StoredQrVehicle,
  type TravelMode,
} from "@/lib/qr-storage";

import { PassengerPageHeader } from "../passenger-page-header";
import { BoardedConfirmation } from "./boarded-confirmation";

type Status = "loading" | "ready" | "offline" | "error";

const currency = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });

const CATEGORY_DISPLAY: Record<PassengerCategory, string> = {
  GENERAL: "General",
  STUDENT: "Estudiante",
  INAPAM: "INAPAM",
};

const FARE_LABEL_BY_CATEGORY: Record<PassengerCategory, string> = {
  GENERAL: "tarifa general",
  STUDENT: "tarifa estudiante",
  INAPAM: "tarifa INAPAM",
};

// Evita dos POST simultáneos (React ejecuta los efectos dos veces en desarrollo).
let pendingIssue: Promise<StoredQrCredential> | null = null;

/** true = vigente, false = revocada, null = no se pudo saber (sin red, sesión vencida, error). */
async function checkActive(credentialId: string): Promise<boolean | null> {
  try {
    const response = await fetch(`/api/qr/credential?id=${encodeURIComponent(credentialId)}`, {
      cache: "no-store",
    });
    if (!response.ok) return null;
    const body = (await response.json()) as { active?: unknown };
    return typeof body.active === "boolean" ? body.active : null;
  } catch {
    return null;
  }
}

async function issueNew(userId: string): Promise<StoredQrCredential> {
  const response = await fetch("/api/qr/credential", { method: "POST" });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const issued = (await response.json()) as StoredQrCredential;
  await setStoredQrCredential(userId, issued);
  return issued;
}

export interface QrScreenProps {
  userId: string;
  passengerName: string;
  passengerCategory: PassengerCategory;
  boatFareCents: number | null;
  ferryPedestrianFareCents?: number | null;
  initialBoarding: PassengerBoardingView | null;
  initialTrips?: PassengerTripSummary[];
}

export function QrScreen({
  userId,
  passengerName,
  passengerCategory,
  boatFareCents,
  ferryPedestrianFareCents = null,
  initialBoarding,
  initialTrips = [],
}: QrScreenProps) {
  const [status, setStatus] = useState<Status>("loading");
  const [credential, setCredential] = useState<StoredQrCredential | null>(null);
  const [totp, setTotp] = useState<{ step: number; code: string } | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [attempt, setAttempt] = useState(0); // subirlo vuelve a intentar
  const [isOffline, setIsOffline] = useState(false);

  const [travelMode, setTravelMode] = useState<TravelMode>("BOAT");
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null);
  const [vehicles, setVehicles] = useState<StoredQrVehicle[]>([]);
  const [vehiclesLoaded, setVehiclesLoaded] = useState(false);
  const [displayName, setDisplayName] = useState(passengerName);
  const [displayCategory, setDisplayCategory] = useState<PassengerCategory | null>(
    passengerCategory,
  );
  const [displayBoatFareCents, setDisplayBoatFareCents] = useState<number | null>(boatFareCents);
  const [displayFerryPedestrianFareCents, setDisplayFerryPedestrianFareCents] = useState<
    number | null
  >(ferryPedestrianFareCents);

  // Estado del abordaje en vivo (Tarea 3)
  const initialBoardingIdRef = useRef<string | null>(initialBoarding?.boardingId ?? null);
  const celebratedIdRef = useRef<string | null>(null);
  const [existingBoarding, setExistingBoarding] = useState<PassengerBoardingView | null>(
    initialBoarding,
  );
  const [activeTrips, setActiveTrips] = useState<PassengerTripSummary[]>(initialTrips);
  const [confirmedBoarding, setConfirmedBoarding] = useState<PassengerBoardingView | null>(null);
  const [viewingExistingDetail, setViewingExistingDetail] = useState(false);
  const [dismissedFinishedId, setDismissedFinishedId] = useState<string | null>(null);

  useEffect(() => {
    queueMicrotask(() => {
      setDismissedFinishedId(getDismissedFinishedBoardingId(userId));
    });
  }, [userId]);

  // Detectar conexión en línea / sin conexión sin desajustes de hidratación.
  useEffect(() => {
    const syncOnline = () => setIsOffline(!navigator.onLine);
    queueMicrotask(syncOnline);
    window.addEventListener("online", syncOnline);
    window.addEventListener("offline", syncOnline);
    return () => {
      window.removeEventListener("online", syncOnline);
      window.removeEventListener("offline", syncOnline);
    };
  }, []);

  // 1) Conseguir la credencial: del celular, o del servidor si es la primera vez.
  useEffect(() => {
    let cancelled = false;

    (async () => {
      const saved = await getStoredQrCredential(userId);
      if (cancelled) return;

      if (saved) {
        // 1) Mostrar de inmediato la credencial guardada (funciona sin internet).
        setCredential(saved);
        setStatus("ready");
        if (!navigator.onLine) return;

        // 2) Con internet, preguntar si sigue vigente. Solo "false" la descarta.
        if ((await checkActive(saved.credentialId)) !== false) return;
        await deleteStoredQrCredential(userId);
        if (cancelled) return;
        setCredential(null);
        setTotp(null);
        setStatus("loading");
      } else if (!navigator.onLine) {
        setStatus("offline");
        return;
      }

      // 3) Pedir una credencial nueva.
      pendingIssue ??= issueNew(userId).finally(() => {
        pendingIssue = null;
      });
      const issued = await pendingIssue;
      if (cancelled) return;
      setCredential(issued);
      setStatus("ready");
    })().catch(() => {
      if (!cancelled) setStatus("error");
    });

    return () => {
      cancelled = true;
    };
  }, [userId, attempt]);

  // 2) Restaurar preferencias y metadatos guardados en el dispositivo; refrescar vehículos si hay red.
  useEffect(() => {
    let cancelled = false;

    (async () => {
      const [prefs, cachedMeta] = await Promise.all([
        getStoredQrPrefs(userId),
        getStoredQrMeta(userId),
      ]);
      if (cancelled) return;

      if (prefs) {
        setTravelMode(prefs.mode);
        setSelectedVehicleId(prefs.vehicleId);
      }

      const cachedVehicles = cachedMeta?.vehicles ?? [];
      if (cachedMeta) {
        setVehicles(cachedVehicles);
        if (!passengerName && cachedMeta.fullName) setDisplayName(cachedMeta.fullName);
        if (boatFareCents === null && cachedMeta.boatFareCents !== null) {
          setDisplayBoatFareCents(cachedMeta.boatFareCents);
        }
        if (
          ferryPedestrianFareCents === null &&
          cachedMeta.ferryPedestrianFareCents !== undefined &&
          cachedMeta.ferryPedestrianFareCents !== null
        ) {
          setDisplayFerryPedestrianFareCents(cachedMeta.ferryPedestrianFareCents);
        }
      }

      let latestVehicles = cachedVehicles;
      if (navigator.onLine) {
        try {
          const response = await fetch("/api/pasajero/vehiculos", { cache: "no-store" });
          if (response.ok) {
            const body = (await response.json()) as { vehicles?: StoredQrVehicle[] };
            if (Array.isArray(body.vehicles)) {
              latestVehicles = body.vehicles;
              if (!cancelled) setVehicles(latestVehicles);
            }
          }
        } catch {
          // Sin conexión: se conservan los vehículos guardados en IndexedDB.
        }
      }

      if (cancelled) return;
      setVehiclesLoaded(true);

      setSelectedVehicleId((current) =>
        current && latestVehicles.some((v) => v.id === current) ? current : null,
      );

      const resolvedFerryPedestrianFareCents =
        ferryPedestrianFareCents ?? cachedMeta?.ferryPedestrianFareCents ?? null;

      await setStoredQrMeta(userId, {
        fullName: passengerName || cachedMeta?.fullName || "",
        category: passengerCategory,
        boatFareCents: boatFareCents ?? cachedMeta?.boatFareCents ?? null,
        ferryPedestrianFareCents: resolvedFerryPedestrianFareCents,
        vehicles: latestVehicles,
      });
      if (!cancelled) {
        setDisplayName(passengerName || cachedMeta?.fullName || "");
        setDisplayCategory(passengerCategory);
        setDisplayBoatFareCents(boatFareCents ?? cachedMeta?.boatFareCents ?? null);
        setDisplayFerryPedestrianFareCents(resolvedFerryPedestrianFareCents);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [userId, passengerName, passengerCategory, boatFareCents, ferryPedestrianFareCents]);

  // 3) Calcular el código TOTP cada segundo (sin internet): solo recalcula al cambiar de ventana.
  useEffect(() => {
    if (!credential) return;
    let lastStep = -1;

    async function tick() {
      if (!credential) return;
      const now = Date.now();
      const { secret, stepSeconds } = credential;
      setSecondsLeft(stepSeconds - (Math.floor(now / 1000) % stepSeconds));

      const step = timeStepAt(now, stepSeconds);
      if (step === lastStep) return;
      lastStep = step;
      const code = await codeForTimeStep(secret, step, stepSeconds);
      setTotp({ step, code });
    }

    void tick();
    const id = setInterval(() => void tick(), 1000);
    return () => clearInterval(id);
  }, [credential]);

  // 4) Mantener la pantalla encendida mientras se muestra el QR (opcional).
  useEffect(() => {
    if (status !== "ready" || confirmedBoarding || viewingExistingDetail) return;
    let lock: WakeLockSentinel | null = null;
    navigator.wakeLock
      ?.request("screen")
      .then((l) => (lock = l))
      .catch(() => {});
    return () => {
      void lock?.release();
    };
  }, [status, confirmedBoarding, viewingExistingDetail]);

  // 5) Consultar periódicamente mientras la pantalla esté visible y con red para detectar
  // abordajes nuevos incluso si el viaje anterior ya terminó o fue cancelado.
  const activeBoardingStatus =
    confirmedBoarding?.departureStatus ?? existingBoarding?.departureStatus ?? null;
  const pollMs = passengerBoardingPollMs(activeBoardingStatus, "qr");

  const pollBoarding = useCallback(async () => {
    if (!navigator.onLine || document.visibilityState !== "visible") return;
    try {
      const response = await fetch("/api/pasajero/abordaje", { cache: "no-store" });
      if (!response.ok) return;
      const body = (await response.json()) as {
        boarding?: PassengerBoardingView | null;
        trips?: PassengerTripSummary[];
      };
      const current = body.boarding ?? null;
      if (Array.isArray(body.trips)) {
        setActiveTrips(body.trips);
      }

      if (current) {
        if (current.boardingId !== initialBoardingIdRef.current) {
          if (celebratedIdRef.current !== current.boardingId) {
            celebratedIdRef.current = current.boardingId;
            try {
              navigator.vibrate?.([40, 30, 60]);
            } catch {
              // Vibración no soportada o bloqueada.
            }
          }
          setConfirmedBoarding(current);
          setViewingExistingDetail(false);
        } else {
          setExistingBoarding(current);
        }
      } else {
        setExistingBoarding(null);
        setConfirmedBoarding(null);
      }
    } catch {
      // Sin internet: no interrumpe el QR.
    }
  }, []);

  useEffect(() => {
    const id = setInterval(() => void pollBoarding(), pollMs);
    return () => clearInterval(id);
  }, [pollMs, pollBoarding]);

  function handleDismissFinished(boardingId: string) {
    dismissFinishedBoardingId(userId, boardingId);
    setDismissedFinishedId(boardingId);
    setConfirmedBoarding(null);
    setViewingExistingDetail(false);
    setExistingBoarding(null);
    initialBoardingIdRef.current = boardingId;
  }

  function handleBackToQrFromConfirmed() {
    if (confirmedBoarding) {
      initialBoardingIdRef.current = confirmedBoarding.boardingId;
      setExistingBoarding(confirmedBoarding);
    }
    setConfirmedBoarding(null);
    setViewingExistingDetail(false);
  }

  function handleAllCancelled() {
    initialBoardingIdRef.current = null;
    setConfirmedBoarding(null);
    setViewingExistingDetail(false);
    setExistingBoarding(null);
    void pollBoarding();
  }

  function companionReservedFor(target: PassengerBoardingView): PassengerTripSummary[] {
    const targetTime = new Date(target.boardedAt).getTime();
    return activeTrips.filter((trip) => {
      if (trip.departureStatus !== "QUEUED") return false;
      if (trip.originDockName !== target.originDockName) return false;
      const tripTime = new Date(trip.boardedAt).getTime();
      if (Number.isNaN(targetTime) || Number.isNaN(tripTime)) return true;
      return Math.abs(tripTime - targetTime) <= 5_000;
    });
  }

  if (
    confirmedBoarding &&
    !(
      (confirmedBoarding.departureStatus === "FINISHED" ||
        confirmedBoarding.departureStatus === "CANCELLED") &&
      dismissedFinishedId === confirmedBoarding.boardingId
    )
  ) {
    return (
      <BoardedConfirmation
        boarding={confirmedBoarding}
        reservedTrips={companionReservedFor(confirmedBoarding)}
        onBackToQr={handleBackToQrFromConfirmed}
        onDismissFinished={handleDismissFinished}
        onTicketsUpdated={() => void pollBoarding()}
        onAllCancelled={handleAllCancelled}
      />
    );
  }

  if (
    viewingExistingDetail &&
    existingBoarding &&
    !(
      (existingBoarding.departureStatus === "FINISHED" ||
        existingBoarding.departureStatus === "CANCELLED") &&
      dismissedFinishedId === existingBoarding.boardingId
    )
  ) {
    return (
      <BoardedConfirmation
        boarding={existingBoarding}
        reservedTrips={companionReservedFor(existingBoarding)}
        onBackToQr={() => setViewingExistingDetail(false)}
        onDismissFinished={handleDismissFinished}
        onTicketsUpdated={() => void pollBoarding()}
        onAllCancelled={handleAllCancelled}
      />
    );
  }

  const selectedVehicle = selectedVehicleId
    ? (vehicles.find((v) => v.id === selectedVehicleId) ?? null)
    : null;
  const activeVehicleId =
    travelMode === "FERRY" && selectedVehicle ? selectedVehicle.id : undefined;

  const payload =
    credential && totp
      ? buildQrPayload({
          credentialId: credential.credentialId,
          code: totp.code,
          vehicleId: activeVehicleId,
        })
      : null;

  const stepSeconds = credential?.stepSeconds ?? 30;
  const countdownRatio =
    secondsLeft !== null && stepSeconds > 0
      ? Math.min(1, Math.max(0, secondsLeft / stepSeconds))
      : 1;
  const isFreshWindow = secondsLeft === stepSeconds;
  const isLowTime = secondsLeft !== null && secondsLeft <= 5;
  const waveOffsetPercent = (1 - countdownRatio) * 100;

  const passengerLine = displayCategory
    ? `${displayName} · ${CATEGORY_DISPLAY[displayCategory]}`
    : displayName;

  const fareLine =
    travelMode === "FERRY"
      ? selectedVehicle
        ? selectedVehicle.fareCents !== null
          ? `Transbordador · ${selectedVehicle.vehicleTypeName} · ${currency.format(selectedVehicle.fareCents / 100)}`
          : `Transbordador · ${selectedVehicle.vehicleTypeName}`
        : displayFerryPedestrianFareCents !== null
          ? `Transbordador · Peatón · ${currency.format(displayFerryPedestrianFareCents / 100)}`
          : "Transbordador · Peatón"
      : displayBoatFareCents !== null
        ? `Lancha · ${FARE_LABEL_BY_CATEGORY[displayCategory ?? "GENERAL"]} ${currency.format(displayBoatFareCents / 100)}`
        : `Lancha · ${FARE_LABEL_BY_CATEGORY[displayCategory ?? "GENERAL"]}`;

  function handleSelectMode(nextMode: TravelMode) {
    setTravelMode(nextMode);
    void setStoredQrPrefs(userId, { mode: nextMode, vehicleId: selectedVehicleId });
  }

  function handleSelectOnFoot() {
    setSelectedVehicleId(null);
    void setStoredQrPrefs(userId, { mode: "FERRY", vehicleId: null });
  }

  function handleSelectVehicle(vehicleId: string) {
    const nextVehicleId = selectedVehicleId === vehicleId ? null : vehicleId;
    setSelectedVehicleId(nextVehicleId);
    void setStoredQrPrefs(userId, { mode: "FERRY", vehicleId: nextVehicleId });
  }

  const showExistingBanner =
    existingBoarding !== null &&
    existingBoarding.departureStatus !== "IN_TRANSIT" &&
    existingBoarding.departureStatus !== "FINISHED" &&
    existingBoarding.departureStatus !== "CANCELLED";

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-3.5 px-4 pt-[max(env(safe-area-inset-top),1rem)] pb-6">
      {/* Encabezado */}
      <PassengerPageHeader title="Mi QR para abordar" />

      {/* Franja sin conexión */}
      {isOffline && status === "ready" && (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-xl bg-[#4a5b68] px-3.5 py-2.5 text-sm font-bold text-white"
        >
          <WifiOff className="size-4 shrink-0" aria-hidden="true" />
          <span>Sin conexión · tu QR sigue funcionando</span>
        </div>
      )}

      {/* Aviso compacto si ya tiene un abordaje vigente antes de abrir la pantalla */}
      {showExistingBanner && (
        <div
          role="status"
          className="border-success-ink/25 bg-success-bg text-success-ink flex items-center justify-between gap-2.5 rounded-[14px] border px-3.5 py-2.5 text-sm"
        >
          <span className="flex min-w-0 items-center gap-2 font-bold">
            <CircleCheck className="size-4 shrink-0" aria-hidden="true" />
            <span className="truncate">
              {existingBoarding.seats && existingBoarding.seats.length > 1
                ? `Ya abordaste: ${existingBoarding.ticketCount ?? existingBoarding.seats.length} boletos (lugares ${formatSeatList(existingBoarding.seats)}) en ${existingBoarding.vesselName}`
                : `Ya abordaste: lugar ${existingBoarding.seatNumber} en ${existingBoarding.vesselName}`}
            </span>
          </span>
          <button
            type="button"
            onClick={() => setViewingExistingDetail(true)}
            className="text-success-ink shrink-0 cursor-pointer touch-manipulation rounded px-2 py-1 text-xs font-bold underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-[#1e4d2e]/40"
          >
            Ver detalle
          </button>
        </div>
      )}

      {/* Selector segmentado "¿Cómo viajas?" */}
      <div
        role="group"
        aria-label="¿Cómo viajas?"
        className="grid grid-cols-2 gap-1.5 rounded-[14px] bg-[#e4ebf0] p-1"
      >
        <button
          type="button"
          aria-pressed={travelMode === "BOAT"}
          onClick={() => handleSelectMode("BOAT")}
          className={
            "pressable focus-visible:ring-brand-accent/40 min-h-11 cursor-pointer touch-manipulation rounded-[10px] px-2.5 text-[15px] font-bold transition-[background-color,color,box-shadow] duration-150 outline-none focus-visible:ring-2 " +
            (travelMode === "BOAT"
              ? "text-brand bg-white shadow-[0_1px_3px_rgb(15_36_51/0.14)]"
              : "text-ink-muted bg-transparent")
          }
        >
          Lancha
        </button>
        <button
          type="button"
          aria-pressed={travelMode === "FERRY"}
          onClick={() => handleSelectMode("FERRY")}
          className={
            "pressable focus-visible:ring-brand-accent/40 min-h-11 cursor-pointer touch-manipulation rounded-[10px] px-2.5 text-[15px] font-bold transition-[background-color,color,box-shadow] duration-150 outline-none focus-visible:ring-2 " +
            (travelMode === "FERRY"
              ? "text-brand bg-white shadow-[0_1px_3px_rgb(15_36_51/0.14)]"
              : "text-ink-muted bg-transparent")
          }
        >
          Transbordador
        </button>
      </div>

      {/* Opciones cuando elige "Transbordador": a pie o con vehículo */}
      {travelMode === "FERRY" && (
        <section aria-label="Elige cómo cruzas en el transbordador" className="flex flex-col gap-2">
          <p className="text-ink-muted text-sm">
            Elige tu vehículo o «Voy a pie». Este QR es para el transbordador.
          </p>

          <div className="flex flex-col gap-2">
            <button
              type="button"
              aria-pressed={selectedVehicle === null}
              onClick={handleSelectOnFoot}
              className={
                "pressable focus-visible:ring-brand-accent/40 flex min-h-14 w-full cursor-pointer touch-manipulation items-center justify-between gap-3 rounded-[14px] bg-white px-3.5 py-2.5 text-left transition-[border-color,background-color] duration-150 outline-none focus-visible:ring-4 " +
                (selectedVehicle === null
                  ? "border-brand-accent border-2 bg-[#f7fbfc]"
                  : "border-line hover:border-brand/40 border")
              }
            >
              <span className="flex min-w-0 items-center gap-3">
                <span
                  aria-hidden="true"
                  className="border-line bg-surface text-brand flex size-12 shrink-0 items-center justify-center rounded-xl border"
                >
                  <User className="size-6" />
                </span>
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-ink truncate text-[15px] font-bold">
                    Voy a pie (sin vehículo)
                  </span>
                  <span className="text-ink-muted text-[13px]">
                    {displayFerryPedestrianFareCents !== null
                      ? `Peatón · ${currency.format(displayFerryPedestrianFareCents / 100)}`
                      : "Peatón"}
                  </span>
                </span>
              </span>
              <span
                className={
                  "shrink-0 text-[13px] font-bold " +
                  (selectedVehicle === null ? "text-brand-accent" : "text-ink-muted")
                }
              >
                {selectedVehicle === null ? "Elegido" : "Elegir"}
              </span>
            </button>

            {vehicles.map((vehicle) => {
              const isSelected = selectedVehicle?.id === vehicle.id;
              return (
                <button
                  key={vehicle.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => handleSelectVehicle(vehicle.id)}
                  className={
                    "pressable focus-visible:ring-brand-accent/40 flex min-h-14 w-full cursor-pointer touch-manipulation items-center justify-between gap-3 rounded-[14px] bg-white px-3.5 py-2.5 text-left transition-[border-color,background-color] duration-150 outline-none focus-visible:ring-4 " +
                    (isSelected
                      ? "border-brand-accent border-2 bg-[#f7fbfc]"
                      : "border-line hover:border-brand/40 border")
                  }
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <VehicleIcon
                      typeName={vehicle.vehicleTypeName}
                      color={vehicle.color}
                      bodyStyle={bodyStyleFor({
                        kind: vehicleKindFromTypeName(vehicle.vehicleTypeName),
                        brand: vehicle.brand,
                        model: vehicle.model,
                      })}
                      variant="badge"
                      size="md"
                    />
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="text-ink truncate text-[15px] font-bold">
                        {vehicle.brand} {vehicle.model} · {vehicle.color}
                      </span>
                      <span className="text-ink-muted text-[13px]">
                        {vehicle.vehicleTypeName} · {vehicle.plate ?? "Sin placas"}
                      </span>
                    </span>
                  </span>
                  <span
                    className={
                      "shrink-0 text-[13px] font-bold " +
                      (isSelected ? "text-brand-accent" : "text-ink-muted")
                    }
                  >
                    {isSelected ? "Elegido" : "Elegir"}
                  </span>
                </button>
              );
            })}
          </div>

          {vehicles.length === 0 && vehiclesLoaded && (
            <Link
              href="/pasajero/vehiculos"
              className="pressable border-line-strong text-brand hover:border-brand/40 focus-visible:ring-brand-accent/40 inline-flex min-h-11 w-full cursor-pointer touch-manipulation items-center justify-center rounded-xl border bg-white px-4 text-sm font-bold outline-none focus-visible:ring-4"
            >
              Registrar un vehículo
            </Link>
          )}
        </section>
      )}

      {/* Estados de carga / sin conexión inicial / error */}
      {(status === "loading" || (status === "ready" && !payload)) && <SkeletonQr hideHeading />}

      {status === "offline" && (
        <div
          role="alert"
          className="border-line rounded-[22px] border bg-white p-6 text-center shadow-xs"
        >
          <p className="text-ink text-base font-bold">Necesitas conexión la primera vez</p>
          <p className="text-ink-muted mt-1.5 text-sm">
            Conéctate una vez a internet para activar tu QR. Después funcionará sin conexión.
          </p>
        </div>
      )}

      {status === "error" && (
        <div
          role="alert"
          className="border-line flex flex-col items-center gap-3 rounded-[22px] border bg-white p-6 text-center shadow-xs"
        >
          <p className="text-ink text-base font-bold">No pudimos activar tu QR.</p>
          <button
            type="button"
            onClick={() => {
              setStatus("loading");
              setAttempt((n) => n + 1);
            }}
            className="pressable bg-brand hover:bg-brand-hover focus-visible:ring-brand-accent/40 min-h-11 cursor-pointer touch-manipulation rounded-xl px-5 text-sm font-bold text-white outline-none focus-visible:ring-4"
          >
            Reintentar
          </button>
        </div>
      )}

      {/* Tarjeta principal del QR */}
      {status === "ready" && payload && totp && (
        <>
          <section
            aria-label="Código QR de abordaje"
            className="border-line flex flex-col items-center gap-3.5 rounded-[22px] border bg-white p-5 shadow-[0_2px_10px_rgb(15_36_51/0.05)]"
          >
            {/* data-qr: el mismo texto que dibuja el QR; lo usan las pruebas de punta a punta. */}
            <div
              role="img"
              aria-label="Código QR de abordaje"
              data-qr={payload}
              className="aspect-square w-full max-w-[264px] rounded-xl bg-white p-2.5"
            >
              <div key={totp.step} className="qr-refresh-fade h-full w-full">
                <QRCodeSVG
                  value={payload}
                  size={256}
                  level="M"
                  bgColor="#FFFFFF"
                  fgColor="#000000"
                  marginSize={2}
                  className="h-full w-full"
                />
              </div>
            </div>

            {/* Cuenta regresiva con ola de agua */}
            <div className="flex w-full flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="text-ink-muted">El código cambia cada {stepSeconds} s</span>
                <span
                  className={
                    "font-bold tabular-nums transition-colors duration-300 " +
                    (isLowTime ? "text-warning-ink" : "text-ink")
                  }
                  aria-live="off"
                >
                  Se renueva en {secondsLeft} s
                </span>
              </div>
              <div
                role="progressbar"
                aria-label="Tiempo restante del código QR"
                aria-valuemin={0}
                aria-valuemax={stepSeconds}
                aria-valuenow={secondsLeft ?? stepSeconds}
                className="relative h-3.5 w-full overflow-hidden rounded-full bg-[#e4ebf0]"
              >
                <div
                  className={
                    "relative h-full w-full overflow-hidden rounded-full " +
                    (isFreshWindow
                      ? "transition-none"
                      : "transition-transform duration-1000 ease-linear motion-reduce:transition-none")
                  }
                  style={{ transform: `translateX(-${waveOffsetPercent}%)` }}
                >
                  <svg
                    viewBox="0 0 240 20"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                    className="qr-wave block h-full w-[200%]"
                  >
                    {/* Cresta clara de la ola */}
                    <path
                      d="M0 7 Q15 2 30 7 T60 7 T90 7 T120 7 T150 7 T180 7 T210 7 T240 7 L240 20 L0 20 Z"
                      className={
                        "transition-colors duration-300 " +
                        (isLowTime ? "fill-[#f5ad0a]" : "fill-sky")
                      }
                    />
                    {/* Cuerpo profundo del agua */}
                    <path
                      d="M0 10 Q15 6 30 10 T60 10 T90 10 T120 10 T150 10 T180 10 T210 10 T240 10 L240 20 L0 20 Z"
                      className={
                        "transition-colors duration-300 " +
                        (isLowTime ? "fill-[#d97706]" : "fill-brand-accent")
                      }
                    />
                  </svg>
                </div>
              </div>
            </div>

            {/* Nombre, categoría y tarifa */}
            <div className="flex flex-col items-center gap-0.5 text-center">
              <p className="text-ink text-base font-bold">{passengerLine}</p>
              <p className="text-ink-muted text-sm tabular-nums">{fareLine}</p>
            </div>
          </section>

          {/* Aviso verde de uso sin internet */}
          <div className="bg-success-bg text-success-ink flex items-center gap-2.5 rounded-[14px] px-3.5 py-3 text-sm leading-snug">
            <Check className="size-5 shrink-0" aria-hidden="true" />
            <span>
              Funciona sin internet. Muéstralo al administrador del muelle y sube el brillo de tu
              pantalla.
            </span>
          </div>
        </>
      )}
    </main>
  );
}
