"use client";

import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BellRing,
  CheckCircle2,
  Clock,
  Play,
  ShieldAlert,
  Ship,
  Users,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useState, useTransition } from "react";

import type {
  DepartureRecord,
  DockSummary,
  EligibleVessel,
  WaitlistEntryRecord,
} from "@/application/departures/ports";
import type { ServiceRequestKind, ServiceRequestStatus } from "@/application/schedule/ports";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { canOperateKind, type StaffArea } from "@/domain/auth/staff-area";
import type { VesselKind } from "@/domain/fleet/vessel";
import {
  INCIDENT_DESCRIPTION_INPUT_PROPS,
  INCIDENT_TYPE_INPUT_PROPS,
  SHORT_REASON_INPUT_PROPS,
  WAITLIST_LABEL_INPUT_PROPS,
} from "@/domain/shared/input-limits";

import {
  addToWaitlistAction,
  cancelServiceChangeRequestAction,
  closeBoardingAction,
  confirmArrivalAction,
  confirmQueueExitAction,
  confirmSeatReleaseAction,
  confirmTripStartAction,
  enqueueDepartureAction,
  rejectArrivalAction,
  rejectQueueExitAction,
  rejectSeatReleaseAction,
  rejectTripStartAction,
  reorderQueueAction,
  reportIncidentAction,
  requestServiceChangeAction,
  respondServiceChangeRequestAction,
  startNextBoardingAction,
} from "./actions";

export interface ServiceRequestView {
  id: string;
  kind: ServiceRequestKind;
  reason: string;
  extraEndsAtLabel: string | null;
  requestingDockName: string;
  targetDockName: string;
  requestedByName: string;
  status: ServiceRequestStatus;
  respondedByName: string | null;
  respondedAtIso: string | null;
  responseReason: string | null;
  createdAtIso: string;
}

function describeServiceRequestKind(
  kind: ServiceRequestKind,
  extraEndsAtLabel: string | null,
): string {
  switch (kind) {
    case "SUSPEND":
      return "suspender el servicio";
    case "RESUME":
      return "reanudar el servicio";
    case "EXTRA_ON":
      return extraEndsAtLabel
        ? `servicio extraordinario hasta ${extraEndsAtLabel}`
        : "servicio extraordinario";
    case "EXTRA_OFF":
      return "quitar el servicio extraordinario";
  }
}

const SERVICE_REQUEST_ACTION_LABEL: Record<ServiceRequestKind, string> = {
  SUSPEND: "Solicitar suspensión",
  RESUME: "Solicitar reanudación",
  EXTRA_ON: "Solicitar servicio extraordinario",
  EXTRA_OFF: "Solicitar quitar servicio extraordinario",
};

const DISMISSED_REJECT_STORAGE_KEY = "pl:dismissed-service-reject";

export interface PendingArrivalItem {
  departureId: string;
  vesselCode: string;
  vesselName: string;
  vesselKind: VesselKind;
  driverName: string;
  createdAtIso: string;
  isReturn: boolean;
}

export interface PendingStartItem {
  departureId: string;
  vesselCode: string;
  vesselName: string;
  vesselKind: VesselKind;
  driverName: string;
  destinationDockName: string;
  occupiedSeats: number;
  passengerCapacity: number;
  requestedAtIso: string;
}

export interface PendingSeatReleaseItem {
  departureId: string;
  vesselCode: string;
  vesselName: string;
  driverName: string;
  occupiedSeats: number;
  passengerCapacity: number;
  availableSeats: number;
  requestedAtIso: string;
}

export interface PendingQueueExitItem {
  departureId: string;
  vesselCode: string;
  vesselName: string;
  vesselKind: VesselKind;
  driverName: string;
  queuePosition: number | null;
  reservedSeatsCount: number;
  requestedAtIso: string;
}

interface BoardingTimeoutInfo {
  overdue: boolean;
  elapsedMinutes: number;
  maxMinutes: number;
}

interface OperationClientProps {
  docks: DockSummary[];
  selectedDockId: string;
  lockDock: boolean;
  area?: StaffArea;
  vessels: EligibleVessel[];
  boatBoarding: DepartureRecord | null;
  ferryBoarding: DepartureRecord | null;
  boatQueued: DepartureRecord[];
  ferryQueued: DepartureRecord[];
  pendingArrivals: PendingArrivalItem[];
  pendingStarts: PendingStartItem[];
  pendingSeatReleases?: PendingSeatReleaseItem[];
  pendingQueueExits?: PendingQueueExitItem[];
  waitlist: WaitlistEntryRecord[];
  activeDepartures?: DepartureRecord[];
  serviceOpen?: boolean;
  serviceSuspended?: boolean;
  serviceReason?: string | null;
  extraServiceActive?: boolean;
  extraServiceEndsAtLabel?: string | null;
  incomingServiceRequests?: ServiceRequestView[];
  outgoingPendingRequest?: ServiceRequestView | null;
  recentRejectedRequest?: ServiceRequestView | null;
  boatBoardingTimeout?: BoardingTimeoutInfo;
  ferryBoardingTimeout?: BoardingTimeoutInfo;
  tripsSlot?: ReactNode;
}

const timeFormat = new Intl.DateTimeFormat("es-MX", {
  timeZone: "America/Mexico_City",
  hour: "2-digit",
  minute: "2-digit",
});

const AUTO_REFRESH_MS = 7_000;

type RejectTarget =
  | { type: "arrival"; departureId: string; label: string }
  | { type: "start"; departureId: string; label: string }
  | { type: "seat-release"; departureId: string; label: string }
  | { type: "queue-exit"; departureId: string; label: string }
  | null;

export function OperationClient({
  docks,
  selectedDockId,
  lockDock,
  area = null,
  vessels,
  boatBoarding,
  ferryBoarding,
  boatQueued,
  ferryQueued,
  pendingArrivals,
  pendingStarts,
  pendingSeatReleases = [],
  pendingQueueExits = [],
  waitlist,
  activeDepartures = [],
  serviceOpen = true,
  serviceSuspended = false,
  serviceReason = null,
  extraServiceActive = false,
  extraServiceEndsAtLabel = null,
  incomingServiceRequests = [],
  outgoingPendingRequest = null,
  recentRejectedRequest = null,
  boatBoardingTimeout = { overdue: false, elapsedMinutes: 0, maxMinutes: 20 },
  ferryBoardingTimeout = { overdue: false, elapsedMinutes: 0, maxMinutes: 20 },
  tripsSlot,
}: OperationClientProps) {
  const router = useRouter();
  const [vesselId, setVesselId] = useState(vessels[0]?.id ?? "");
  const defaultDest = docks.find((d) => d.id !== selectedDockId)?.id ?? docks[0]?.id ?? "";
  const [destinationDockId, setDestinationDockId] = useState(defaultDest);
  const [waitlistLabel, setWaitlistLabel] = useState("");
  const [serviceDraftKind, setServiceDraftKind] = useState<ServiceRequestKind | null>(null);
  const [serviceReasonInput, setServiceReasonInput] = useState("");
  const [serviceExtraEndsAtTime, setServiceExtraEndsAtTime] = useState("23:00");
  const [confirmSendServiceOpen, setConfirmSendServiceOpen] = useState(false);
  const [confirmWithdrawOpen, setConfirmWithdrawOpen] = useState(false);
  const [acceptServiceTarget, setAcceptServiceTarget] = useState<ServiceRequestView | null>(null);
  const [rejectServiceTarget, setRejectServiceTarget] = useState<ServiceRequestView | null>(null);
  const [rejectServiceReason, setRejectServiceReason] = useState("");
  const [confirmRejectServiceOpen, setConfirmRejectServiceOpen] = useState(false);
  const [dismissedRejectId, setDismissedRejectId] = useState<string | null>(null);
  const [incidentVesselId, setIncidentVesselId] = useState(vessels[0]?.id ?? "");
  const [incidentDepartureId, setIncidentDepartureId] = useState("");
  const [incidentType, setIncidentType] = useState("FALLA_MECANICA");
  const [incidentDescription, setIncidentDescription] = useState("");
  const [incidentResolution, setIncidentResolution] = useState<"REASSIGN" | "REFUND">("REASSIGN");
  const [dismissedTimeouts, setDismissedTimeouts] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  // Estado para rechazar llegada o salida con motivo obligatorio + ConfirmDialog.
  const [rejectDraft, setRejectDraft] = useState<RejectTarget>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [confirmRejectOpen, setConfirmRejectOpen] = useState(false);

  // Recordar si el admin ya vio el último rechazo reciente en este navegador.
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(DISMISSED_REJECT_STORAGE_KEY);
      if (saved) queueMicrotask(() => setDismissedRejectId(saved));
    } catch {
      // Sin acceso a localStorage: se conserva visible hasta refrescar.
    }
  }, []);

  // Actualización periódica silenciosa cada 7 s mientras la pestaña esté visible.
  useEffect(() => {
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        router.refresh();
      }
    }, AUTO_REFRESH_MS);
    return () => clearInterval(interval);
  }, [router]);

  const dockMap = new Map(docks.map((d) => [d.id, `${d.code} — ${d.name}`]));
  const dockNameMap = new Map(docks.map((d) => [d.id, d.name]));
  const vesselMap = new Map(vessels.map((v) => [v.id, v]));

  const pendingTotal =
    pendingArrivals.length +
    pendingStarts.length +
    pendingSeatReleases.length +
    pendingQueueExits.length;

  function handleConfirmArrival(departureId: string) {
    startTransition(async () => {
      const res = await confirmArrivalAction({ departureId });
      setFeedback({ ok: res.ok, text: res.message });
    });
  }

  function handleConfirmStart(departureId: string) {
    startTransition(async () => {
      const res = await confirmTripStartAction({ departureId });
      setFeedback({ ok: res.ok, text: res.message });
    });
  }

  function handleConfirmSeatRelease(departureId: string) {
    startTransition(async () => {
      const res = await confirmSeatReleaseAction({ departureId });
      setFeedback({ ok: res.ok, text: res.message });
    });
  }

  function handleConfirmQueueExit(departureId: string) {
    startTransition(async () => {
      const res = await confirmQueueExitAction({ departureId });
      setFeedback({ ok: res.ok, text: res.message });
    });
  }

  function executeReject() {
    if (!rejectDraft) return;
    const reason = rejectReason.trim();
    if (reason.length < 3) return;
    const target = rejectDraft;
    setConfirmRejectOpen(false);
    startTransition(async () => {
      const res =
        target.type === "arrival"
          ? await rejectArrivalAction({ departureId: target.departureId, reason })
          : target.type === "start"
            ? await rejectTripStartAction({ departureId: target.departureId, reason })
            : target.type === "seat-release"
              ? await rejectSeatReleaseAction({ departureId: target.departureId, reason })
              : await rejectQueueExitAction({ departureId: target.departureId, reason });
      setFeedback({ ok: res.ok, text: res.message });
      if (res.ok) {
        setRejectDraft(null);
        setRejectReason("");
      }
    });
  }

  function handleEnqueue(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await enqueueDepartureAction({
        vesselId,
        originDockId: selectedDockId,
        destinationDockId,
      });
      setFeedback({ ok: res.ok, text: res.message });
    });
  }

  function handleMove(kind: VesselKind, list: DepartureRecord[], index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= list.length) return;
    const next = [...list];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    startTransition(async () => {
      const res = await reorderQueueAction({
        dockId: selectedDockId,
        vesselKind: kind,
        orderedDepartureIds: next.map((d) => d.id),
      });
      setFeedback({ ok: res.ok, text: res.message });
    });
  }

  function handleOpenNextBoarding(vesselKind: VesselKind) {
    startTransition(async () => {
      const res = await startNextBoardingAction({ dockId: selectedDockId, vesselKind });
      setFeedback({ ok: res.ok, text: res.message });
    });
  }

  function handleCloseBoarding(departureId: string) {
    startTransition(async () => {
      const res = await closeBoardingAction({ departureId });
      setFeedback({ ok: res.ok, text: res.message });
    });
  }

  function handleAddWaitlist(e: React.FormEvent) {
    e.preventDefault();
    if (!waitlistLabel.trim()) return;
    startTransition(async () => {
      const res = await addToWaitlistAction({
        dockId: selectedDockId,
        label: waitlistLabel.trim(),
      });
      if (res.ok) setWaitlistLabel("");
      setFeedback({ ok: res.ok, text: res.message });
    });
  }

  function executeSendServiceRequest() {
    if (!serviceDraftKind || !serviceReasonInput.trim()) return;
    const kind = serviceDraftKind;
    const reason = serviceReasonInput.trim();
    const extraEndsAtTime = kind === "EXTRA_ON" ? serviceExtraEndsAtTime : null;
    setConfirmSendServiceOpen(false);
    startTransition(async () => {
      const res = await requestServiceChangeAction({ kind, reason, extraEndsAtTime });
      if (res.ok) {
        setServiceDraftKind(null);
        setServiceReasonInput("");
      }
      setFeedback({ ok: res.ok, text: res.message });
    });
  }

  function executeWithdrawServiceRequest() {
    if (!outgoingPendingRequest) return;
    const requestId = outgoingPendingRequest.id;
    setConfirmWithdrawOpen(false);
    startTransition(async () => {
      const res = await cancelServiceChangeRequestAction({ requestId });
      setFeedback({ ok: res.ok, text: res.message });
    });
  }

  function executeAcceptServiceRequest() {
    if (!acceptServiceTarget) return;
    const requestId = acceptServiceTarget.id;
    setAcceptServiceTarget(null);
    startTransition(async () => {
      const res = await respondServiceChangeRequestAction({ requestId, accept: true });
      setFeedback({ ok: res.ok, text: res.message });
    });
  }

  function executeRejectServiceRequest() {
    if (!rejectServiceTarget || !rejectServiceReason.trim()) return;
    const requestId = rejectServiceTarget.id;
    const responseReason = rejectServiceReason.trim();
    setConfirmRejectServiceOpen(false);
    startTransition(async () => {
      const res = await respondServiceChangeRequestAction({
        requestId,
        accept: false,
        responseReason,
      });
      if (res.ok) {
        setRejectServiceTarget(null);
        setRejectServiceReason("");
      }
      setFeedback({ ok: res.ok, text: res.message });
    });
  }

  function handleDismissRecentRejection(requestId: string) {
    setDismissedRejectId(requestId);
    try {
      window.localStorage.setItem(DISMISSED_REJECT_STORAGE_KEY, requestId);
    } catch {
      // Sin persistencia local: ya quedó oculto en estado.
    }
  }

  function handleReportIncident(e: React.FormEvent) {
    e.preventDefault();
    if (!incidentVesselId || !incidentDescription.trim()) return;
    startTransition(async () => {
      const res = await reportIncidentAction({
        vesselId: incidentVesselId,
        departureId: incidentDepartureId || null,
        type: incidentType,
        description: incidentDescription.trim(),
        action: incidentResolution,
      });
      if (res.ok) {
        setIncidentDescription("");
        setIncidentDepartureId("");
      }
      setFeedback({ ok: res.ok, text: res.message });
    });
  }

  const overdueList = [
    boatBoarding && boatBoardingTimeout.overdue && !dismissedTimeouts[boatBoarding.id]
      ? { departure: boatBoarding, timeout: boatBoardingTimeout }
      : null,
    ferryBoarding && ferryBoardingTimeout.overdue && !dismissedTimeouts[ferryBoarding.id]
      ? { departure: ferryBoarding, timeout: ferryBoardingTimeout }
      : null,
  ].filter((x): x is { departure: DepartureRecord; timeout: BoardingTimeoutInfo } => x !== null);

  return (
    <div className="text-ink space-y-6">
      {/* Barra de muelle y horario */}
      <div className="border-line flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-white p-4 shadow-xs">
        <div className="space-y-1">
          <p className="text-ink-muted text-xs font-bold tracking-wider uppercase">
            Muelle de operación
          </p>
          <p className="font-heading text-ink text-lg font-bold">
            {dockMap.get(selectedDockId) ?? selectedDockId}
          </p>
          <p className="text-ink-muted flex flex-wrap items-center gap-2 text-xs">
            <span>Estado de horario:</span>
            <span
              className={`rounded-full px-2.5 py-0.5 font-bold ${
                serviceOpen ? "bg-success-bg text-success-ink" : "bg-warning-bg text-warning-ink"
              }`}
            >
              {serviceOpen ? "Abierto" : "Fuera de horario"}
            </span>
            {extraServiceActive && (
              <span className="rounded-full bg-sky-100 px-2.5 py-0.5 font-bold text-sky-900">
                Servicio extraordinario activo
              </span>
            )}
            {!serviceOpen && serviceReason && <span>— {serviceReason}</span>}
          </p>
        </div>

        {!lockDock && docks.length > 1 && (
          <div className="flex items-center gap-2">
            {docks.map((d) => (
              <a
                key={d.id}
                href={`/admin/operacion?dockId=${d.id}`}
                className={`min-h-11 rounded-xl px-4 py-2 text-sm font-bold ${
                  d.id === selectedDockId
                    ? "bg-brand text-white"
                    : "border-line-strong text-ink hover:bg-surface border bg-white"
                }`}
              >
                {d.code}
              </a>
            ))}
          </div>
        )}
      </div>

      {/* Solicitudes de servicio recibidas del otro muelle */}
      {incomingServiceRequests.length > 0 && (
        <section
          aria-labelledby="solicitudes-servicio-heading"
          className="bg-warning-bg/80 space-y-3 rounded-2xl border-2 border-[#c27803] p-5 shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BellRing className="size-5 text-[#9a5b00]" aria-hidden="true" />
              <h2
                id="solicitudes-servicio-heading"
                className="font-heading text-ink text-xl font-bold"
              >
                Solicitudes recibidas
              </h2>
            </div>
            <span className="rounded-full bg-[#9a5b00] px-3 py-0.5 text-xs font-bold text-white tabular-nums">
              {incomingServiceRequests.length}{" "}
              {incomingServiceRequests.length === 1 ? "pendiente" : "pendientes"}
            </span>
          </div>

          <div className="space-y-3">
            {incomingServiceRequests.map((req) => {
              const isRejecting = rejectServiceTarget?.id === req.id;
              return (
                <article
                  key={req.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-[#c27803]/40 bg-white p-4 shadow-xs"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="bg-warning-bg text-warning-ink rounded-full px-2.5 py-0.5 text-xs font-bold">
                        Solicitud de servicio · {req.requestingDockName}
                      </span>
                      <span className="text-ink-muted text-xs font-semibold tabular-nums">
                        {timeFormat.format(new Date(req.createdAtIso))}
                      </span>
                    </div>
                    <p className="font-heading text-ink text-base font-bold">
                      {req.requestingDockName} solicita{" "}
                      {describeServiceRequestKind(req.kind, req.extraEndsAtLabel)}: {req.reason}
                    </p>
                    <p className="text-ink-muted text-xs">
                      Solicitó: {req.requestedByName}. Al aceptar se aplicará a ambos muelles.
                    </p>
                  </div>

                  {isRejecting ? (
                    <div className="space-y-2 border-t border-amber-200 pt-3">
                      <label
                        htmlFor={`reject-service-${req.id}`}
                        className="text-ink block text-xs font-bold"
                      >
                        Motivo del rechazo (obligatorio)
                      </label>
                      <input
                        id={`reject-service-${req.id}`}
                        type="text"
                        {...SHORT_REASON_INPUT_PROPS}
                        value={rejectServiceReason}
                        onChange={(e) => setRejectServiceReason(e.target.value)}
                        placeholder="Ej. Todavía hay pasajeros esperando abordar"
                        className="border-line-strong text-ink min-h-11 w-full rounded-xl border bg-white px-3 text-sm"
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={isPending || !rejectServiceReason.trim()}
                          onClick={() => setConfirmRejectServiceOpen(true)}
                          className="bg-danger-ink min-h-11 cursor-pointer rounded-xl px-4 text-sm font-bold text-white disabled:opacity-50"
                        >
                          Confirmar rechazo
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRejectServiceTarget(null);
                            setRejectServiceReason("");
                          }}
                          className="border-line-strong text-ink min-h-11 cursor-pointer rounded-xl border bg-white px-4 text-sm font-bold"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => setAcceptServiceTarget(req)}
                        className="bg-brand hover:bg-brand-hover inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-bold text-white disabled:opacity-50"
                      >
                        <CheckCircle2 className="size-4" aria-hidden="true" />
                        Aceptar
                      </button>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => {
                          setRejectServiceTarget(req);
                          setRejectServiceReason("");
                        }}
                        className="border-danger-ink/40 text-danger-ink hover:bg-danger-bg inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border bg-white px-4 text-sm font-bold disabled:opacity-50"
                      >
                        <XCircle className="size-4" aria-hidden="true" />
                        Rechazar
                      </button>
                    </div>
                  )}
                </article>
              );
            })}

            {pendingSeatReleases.map((item) => {
              const isRejecting =
                rejectDraft?.type === "seat-release" &&
                rejectDraft.departureId === item.departureId;
              const freeLabel =
                item.availableSeats === 1
                  ? "1 lugar libre"
                  : `${item.availableSeats} lugares libres`;
              return (
                <article
                  key={`seat-release-${item.departureId}`}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-[#c27803]/40 bg-white p-4 shadow-xs"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-bold text-sky-900">
                        Lancha · Asiento libre
                      </span>
                      <span className="text-ink-muted text-xs font-semibold tabular-nums">
                        {timeFormat.format(new Date(item.requestedAtIso))}
                      </span>
                    </div>
                    <p className="font-heading text-ink text-base font-bold">
                      Asiento libre · {item.vesselName}:{" "}
                      <span className="tabular-nums">{freeLabel}</span>. {item.driverName} pide
                      reabrir el abordaje.
                    </p>
                    <p className="text-ink-muted text-xs tabular-nums">
                      {item.vesselCode} · {item.occupiedSeats}/{item.passengerCapacity} lugares
                      ocupados
                    </p>
                  </div>

                  {isRejecting ? (
                    <div className="space-y-2 border-t border-amber-200 pt-3">
                      <label
                        htmlFor={`reject-seat-release-${item.departureId}`}
                        className="text-ink block text-xs font-bold"
                      >
                        Motivo del rechazo (obligatorio, 3–200 caracteres)
                      </label>
                      <input
                        id={`reject-seat-release-${item.departureId}`}
                        type="text"
                        minLength={3}
                        maxLength={200}
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        placeholder="Ej. La siguiente lancha ya tiene pasajeros abordando"
                        className="border-line-strong text-ink min-h-11 w-full rounded-xl border bg-white px-3 text-sm"
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={isPending || rejectReason.trim().length < 3}
                          onClick={() => setConfirmRejectOpen(true)}
                          className="bg-danger-ink min-h-11 cursor-pointer rounded-xl px-4 text-sm font-bold text-white disabled:opacity-50"
                        >
                          Confirmar rechazo
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRejectDraft(null);
                            setRejectReason("");
                          }}
                          className="border-line-strong text-ink min-h-11 cursor-pointer rounded-xl border bg-white px-4 text-sm font-bold"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={isPending || !serviceOpen}
                        onClick={() => handleConfirmSeatRelease(item.departureId)}
                        className="bg-brand hover:bg-brand-hover inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-bold text-white disabled:opacity-50"
                      >
                        <CheckCircle2 className="size-4" aria-hidden="true" />
                        Reabrir abordaje
                      </button>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => {
                          setRejectDraft({
                            type: "seat-release",
                            departureId: item.departureId,
                            label: `${item.vesselName} (${item.driverName})`,
                          });
                          setRejectReason("");
                        }}
                        className="border-danger-ink/40 text-danger-ink hover:bg-danger-bg inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border bg-white px-4 text-sm font-bold disabled:opacity-50"
                      >
                        <XCircle className="size-4" aria-hidden="true" />
                        Rechazar
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Sección destacada "Por confirmar" (llegadas y solicitudes de salida del chofer) */}
      {pendingTotal > 0 && (
        <section
          aria-labelledby="por-confirmar-heading"
          className="bg-warning-bg/70 space-y-3 rounded-2xl border-2 border-[#c27803] p-5 shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BellRing className="size-5 text-[#9a5b00]" aria-hidden="true" />
              <h2 id="por-confirmar-heading" className="font-heading text-ink text-xl font-bold">
                Por confirmar
              </h2>
            </div>
            <span className="rounded-full bg-[#9a5b00] px-3 py-0.5 text-xs font-bold text-white tabular-nums">
              {pendingTotal} {pendingTotal === 1 ? "pendiente" : "pendientes"}
            </span>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {pendingArrivals.map((item) => {
              const isRejecting =
                rejectDraft?.type === "arrival" && rejectDraft.departureId === item.departureId;
              return (
                <article
                  key={`arr-${item.departureId}`}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-[#c27803]/40 bg-white p-4 shadow-xs"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="bg-warning-bg text-warning-ink rounded-full px-2.5 py-0.5 text-xs font-bold">
                        {item.vesselKind === "FERRY" ? "Transbordador" : "Lancha"} ·{" "}
                        {item.isReturn ? "Regreso de viaje" : "Declaró muelle"}
                      </span>
                      <span className="text-ink-muted text-xs font-semibold tabular-nums">
                        {timeFormat.format(new Date(item.createdAtIso))}
                      </span>
                    </div>
                    <p className="font-heading text-ink text-base font-bold">
                      Llegada: {item.vesselName} ({item.vesselCode}) · {item.driverName} dice estar
                      aquí
                    </p>
                  </div>

                  {isRejecting ? (
                    <div className="space-y-2 border-t border-amber-200 pt-3">
                      <label
                        htmlFor={`reject-arrival-${item.departureId}`}
                        className="text-ink block text-xs font-bold"
                      >
                        Motivo (obligatorio, 3–200 caracteres)
                      </label>
                      <input
                        id={`reject-arrival-${item.departureId}`}
                        type="text"
                        minLength={3}
                        maxLength={200}
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        placeholder="Ej. La embarcación aún no atraca en el muelle"
                        className="border-line-strong text-ink min-h-11 w-full rounded-xl border bg-white px-3 text-sm"
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={isPending || rejectReason.trim().length < 3}
                          onClick={() => setConfirmRejectOpen(true)}
                          className="bg-danger-ink min-h-11 cursor-pointer rounded-xl px-4 text-sm font-bold text-white disabled:opacity-50"
                        >
                          Confirmar que no está
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRejectDraft(null);
                            setRejectReason("");
                          }}
                          className="border-line-strong text-ink min-h-11 cursor-pointer rounded-xl border bg-white px-4 text-sm font-bold"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={isPending || !serviceOpen}
                        onClick={() => handleConfirmArrival(item.departureId)}
                        className="bg-brand hover:bg-brand-hover inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-bold text-white disabled:opacity-50"
                      >
                        <CheckCircle2 className="size-4" aria-hidden="true" />
                        Confirmar llegada
                      </button>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => {
                          setRejectDraft({
                            type: "arrival",
                            departureId: item.departureId,
                            label: `${item.vesselName} (${item.driverName})`,
                          });
                          setRejectReason("");
                        }}
                        className="border-danger-ink/40 text-danger-ink hover:bg-danger-bg inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border bg-white px-4 text-sm font-bold disabled:opacity-50"
                      >
                        <XCircle className="size-4" aria-hidden="true" />
                        No está
                      </button>
                    </div>
                  )}
                </article>
              );
            })}

            {pendingStarts.map((item) => {
              const isRejecting =
                rejectDraft?.type === "start" && rejectDraft.departureId === item.departureId;
              return (
                <article
                  key={`start-${item.departureId}`}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-[#c27803]/40 bg-white p-4 shadow-xs"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-bold text-sky-900">
                        {item.vesselKind === "FERRY" ? "Transbordador" : "Lancha"} · Solicitud de
                        salida
                      </span>
                      <span className="text-ink-muted text-xs font-semibold tabular-nums">
                        {timeFormat.format(new Date(item.requestedAtIso))}
                      </span>
                    </div>
                    <p className="font-heading text-ink text-base font-bold">
                      Salida: {item.vesselName} ({item.vesselCode}) · {item.driverName} pide salir ·{" "}
                      <span className="tabular-nums">
                        {item.occupiedSeats}/{item.passengerCapacity} lugares
                      </span>
                    </p>
                    <p className="text-ink-muted text-xs">Rumbo a {item.destinationDockName}</p>
                  </div>

                  {isRejecting ? (
                    <div className="space-y-2 border-t border-amber-200 pt-3">
                      <label
                        htmlFor={`reject-start-${item.departureId}`}
                        className="text-ink block text-xs font-bold"
                      >
                        Motivo del rechazo (obligatorio, 3–200 caracteres)
                      </label>
                      <input
                        id={`reject-start-${item.departureId}`}
                        type="text"
                        minLength={3}
                        maxLength={200}
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        placeholder="Ej. Faltan pasajeros en fila de taquilla"
                        className="border-line-strong text-ink min-h-11 w-full rounded-xl border bg-white px-3 text-sm"
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={isPending || rejectReason.trim().length < 3}
                          onClick={() => setConfirmRejectOpen(true)}
                          className="bg-danger-ink min-h-11 cursor-pointer rounded-xl px-4 text-sm font-bold text-white disabled:opacity-50"
                        >
                          Confirmar rechazo
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRejectDraft(null);
                            setRejectReason("");
                          }}
                          className="border-line-strong text-ink min-h-11 cursor-pointer rounded-xl border bg-white px-4 text-sm font-bold"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={isPending || !serviceOpen}
                        onClick={() => handleConfirmStart(item.departureId)}
                        className="bg-brand hover:bg-brand-hover inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-bold text-white disabled:opacity-50"
                      >
                        <Play className="size-4" aria-hidden="true" />
                        Confirmar salida
                      </button>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => {
                          setRejectDraft({
                            type: "start",
                            departureId: item.departureId,
                            label: `${item.vesselName} (${item.driverName})`,
                          });
                          setRejectReason("");
                        }}
                        className="border-danger-ink/40 text-danger-ink hover:bg-danger-bg inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border bg-white px-4 text-sm font-bold disabled:opacity-50"
                      >
                        <XCircle className="size-4" aria-hidden="true" />
                        Rechazar
                      </button>
                    </div>
                  )}
                </article>
              );
            })}

            {pendingSeatReleases.map((item) => {
              const isRejecting =
                rejectDraft?.type === "seat-release" &&
                rejectDraft.departureId === item.departureId;
              const freeLabel =
                item.availableSeats === 1
                  ? "1 lugar libre"
                  : `${item.availableSeats} lugares libres`;
              return (
                <article
                  key={`seat-release-${item.departureId}`}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-[#c27803]/40 bg-white p-4 shadow-xs"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-bold text-sky-900">
                        Lancha · Asiento libre
                      </span>
                      <span className="text-ink-muted text-xs font-semibold tabular-nums">
                        {timeFormat.format(new Date(item.requestedAtIso))}
                      </span>
                    </div>
                    <p className="font-heading text-ink text-base font-bold">
                      Asiento libre · {item.vesselName}:{" "}
                      <span className="tabular-nums">{freeLabel}</span>. {item.driverName} pide
                      reabrir el abordaje.
                    </p>
                    <p className="text-ink-muted text-xs tabular-nums">
                      {item.vesselCode} · {item.occupiedSeats}/{item.passengerCapacity} lugares
                      ocupados
                    </p>
                  </div>

                  {isRejecting ? (
                    <div className="space-y-2 border-t border-amber-200 pt-3">
                      <label
                        htmlFor={`reject-seat-release-${item.departureId}`}
                        className="text-ink block text-xs font-bold"
                      >
                        Motivo del rechazo (obligatorio, 3–200 caracteres)
                      </label>
                      <input
                        id={`reject-seat-release-${item.departureId}`}
                        type="text"
                        minLength={3}
                        maxLength={200}
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        placeholder="Ej. La siguiente lancha ya tiene pasajeros abordando"
                        className="border-line-strong text-ink min-h-11 w-full rounded-xl border bg-white px-3 text-sm"
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={isPending || rejectReason.trim().length < 3}
                          onClick={() => setConfirmRejectOpen(true)}
                          className="bg-danger-ink min-h-11 cursor-pointer rounded-xl px-4 text-sm font-bold text-white disabled:opacity-50"
                        >
                          Confirmar rechazo
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRejectDraft(null);
                            setRejectReason("");
                          }}
                          className="border-line-strong text-ink min-h-11 cursor-pointer rounded-xl border bg-white px-4 text-sm font-bold"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={isPending || !serviceOpen}
                        onClick={() => handleConfirmSeatRelease(item.departureId)}
                        className="bg-brand hover:bg-brand-hover inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-bold text-white disabled:opacity-50"
                      >
                        <CheckCircle2 className="size-4" aria-hidden="true" />
                        Reabrir abordaje
                      </button>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => {
                          setRejectDraft({
                            type: "seat-release",
                            departureId: item.departureId,
                            label: `${item.vesselName} (${item.driverName})`,
                          });
                          setRejectReason("");
                        }}
                        className="border-danger-ink/40 text-danger-ink hover:bg-danger-bg inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border bg-white px-4 text-sm font-bold disabled:opacity-50"
                      >
                        <XCircle className="size-4" aria-hidden="true" />
                        Rechazar
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
            {pendingQueueExits.map((item) => {
              const isRejecting =
                rejectDraft?.type === "queue-exit" && rejectDraft.departureId === item.departureId;
              return (
                <article
                  key={`queue-exit-${item.departureId}`}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-[#c27803]/40 bg-white p-4 shadow-xs"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="bg-warning-bg text-warning-ink rounded-full px-2.5 py-0.5 text-xs font-bold">
                        {item.vesselKind === "FERRY" ? "Transbordador" : "Lancha"} · Solicitud de
                        salir de la fila
                      </span>
                      <span className="text-ink-muted text-xs font-semibold tabular-nums">
                        {timeFormat.format(new Date(item.requestedAtIso))}
                      </span>
                    </div>
                    <p className="font-heading text-ink text-base font-bold">
                      {item.vesselName} ({item.vesselCode}) · {item.driverName} pide salir de la
                      fila
                    </p>
                    <p className="text-ink-muted text-xs tabular-nums">
                      {item.queuePosition !== null
                        ? `Posición en fila: #${item.queuePosition}`
                        : "En fila"}
                    </p>
                    {item.reservedSeatsCount > 0 && (
                      <p
                        role="alert"
                        className="bg-warning-bg text-warning-ink rounded-lg border border-amber-300 px-3 py-2 text-xs font-bold"
                      >
                        Esta lancha tiene {item.reservedSeatsCount}{" "}
                        {item.reservedSeatsCount === 1 ? "lugar apartado" : "lugares apartados"}: se
                        reembolsarán al confirmar.
                      </p>
                    )}
                  </div>

                  {isRejecting ? (
                    <div className="space-y-2 border-t border-amber-200 pt-3">
                      <label
                        htmlFor={`reject-queue-exit-${item.departureId}`}
                        className="text-ink block text-xs font-bold"
                      >
                        Motivo del rechazo (obligatorio, 3–200 caracteres)
                      </label>
                      <input
                        id={`reject-queue-exit-${item.departureId}`}
                        type="text"
                        minLength={3}
                        maxLength={200}
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        placeholder="Ej. Eres la única lancha disponible para el siguiente turno"
                        className="border-line-strong text-ink min-h-11 w-full rounded-xl border bg-white px-3 text-sm"
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={isPending || rejectReason.trim().length < 3}
                          onClick={() => setConfirmRejectOpen(true)}
                          className="bg-danger-ink min-h-11 cursor-pointer rounded-xl px-4 text-sm font-bold text-white disabled:opacity-50"
                        >
                          Confirmar rechazo
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRejectDraft(null);
                            setRejectReason("");
                          }}
                          className="border-line-strong text-ink min-h-11 cursor-pointer rounded-xl border bg-white px-4 text-sm font-bold"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleConfirmQueueExit(item.departureId)}
                        className="bg-brand hover:bg-brand-hover inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-bold text-white disabled:opacity-50"
                      >
                        <CheckCircle2 className="size-4" aria-hidden="true" />
                        Confirmar salida de la fila
                      </button>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => {
                          setRejectDraft({
                            type: "queue-exit",
                            departureId: item.departureId,
                            label: `${item.vesselName} (${item.driverName})`,
                          });
                          setRejectReason("");
                        }}
                        className="border-danger-ink/40 text-danger-ink hover:bg-danger-bg inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border bg-white px-4 text-sm font-bold disabled:opacity-50"
                      >
                        <XCircle className="size-4" aria-hidden="true" />
                        Rechazar
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Avisos de tiempo de abordaje excedido */}
      {overdueList.map(({ departure, timeout }) => (
        <div
          key={`timeout-${departure.id}`}
          role="alert"
          className="bg-warning-bg text-warning-ink flex flex-wrap items-center justify-between gap-4 rounded-2xl border-2 border-[#9a5b00] p-4"
        >
          <div className="flex items-start gap-3">
            <Clock className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-heading text-base font-bold">
                {vesselMap.get(departure.vesselId)?.name ?? "La embarcación"} lleva{" "}
                <span className="tabular-nums">{timeout.elapsedMinutes} min</span> abordando con{" "}
                <span className="tabular-nums">
                  {departure.occupiedSeats}/{departure.passengerCapacity}
                </span>{" "}
                lugares (máximo configurado: {timeout.maxMinutes} min)
              </p>
              <p className="text-xs">
                Puedes cerrar el abordaje para despacharla o seguir esperando a que se llene.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={isPending}
              onClick={() => handleCloseBoarding(departure.id)}
              className="bg-brand hover:bg-brand-hover min-h-11 cursor-pointer rounded-xl px-4 text-sm font-bold text-white disabled:opacity-50"
            >
              Cerrar abordaje ahora
            </button>
            <button
              type="button"
              onClick={() => setDismissedTimeouts((prev) => ({ ...prev, [departure.id]: true }))}
              className="min-h-11 cursor-pointer rounded-xl border border-[#9a5b00] bg-white px-4 text-sm font-bold text-[#5c3900]"
            >
              Seguir esperando
            </button>
          </div>
        </div>
      ))}

      {feedback && (
        <div
          role={feedback.ok ? "status" : "alert"}
          className={`rounded-2xl border px-4 py-3 text-sm font-semibold ${
            feedback.ok
              ? "bg-success-bg text-success-ink border-[#1e6b3a]/30"
              : "bg-danger-bg text-danger-ink border-[#a32020]/30"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Paneles separados por tipo: Lanchas y/o Transbordador según el área */}
      <div className={`grid items-start gap-6 ${area === null ? "lg:grid-cols-2" : ""}`}>
        {canOperateKind(area, "BOAT") && (
          <KindOperationPanel
            title="Lanchas"
            vesselKind="BOAT"
            boarding={boatBoarding}
            queued={boatQueued}
            vesselMap={vesselMap}
            dockNameMap={dockNameMap}
            isPending={isPending}
            serviceOpen={serviceOpen}
            onCloseBoarding={handleCloseBoarding}
            onOpenNextBoarding={() => handleOpenNextBoarding("BOAT")}
            onMove={(idx, delta) => handleMove("BOAT", boatQueued, idx, delta)}
          />
        )}
        {canOperateKind(area, "FERRY") && (
          <KindOperationPanel
            title="Transbordador"
            vesselKind="FERRY"
            boarding={ferryBoarding}
            queued={ferryQueued}
            vesselMap={vesselMap}
            dockNameMap={dockNameMap}
            isPending={isPending}
            serviceOpen={serviceOpen}
            onCloseBoarding={handleCloseBoarding}
            onOpenNextBoarding={() => handleOpenNextBoarding("FERRY")}
            onMove={(idx, delta) => handleMove("FERRY", ferryQueued, idx, delta)}
          />
        )}
      </div>

      {/* Formar embarcación a mano + Viajes en tránsito + Lista de espera */}
      <div className="grid items-start gap-6 lg:grid-cols-12">
        <div className="flex flex-col gap-6 lg:col-span-7">
          <section className="border-line rounded-2xl border bg-white p-5 shadow-xs">
            <h2 className="font-heading text-ink text-xl font-bold">Formar embarcación en fila</h2>
            <p className="text-ink-muted mt-0.5 text-xs">
              Al formarla tú manualmente queda con llegada confirmada y abre abordaje al instante si
              no hay otra de su tipo cargando.
            </p>
            <form onSubmit={handleEnqueue} className="mt-4 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="enqueue-vessel" className="text-ink block text-sm font-bold">
                    Embarcación (activa con chofer asignado)
                  </label>
                  <select
                    id="enqueue-vessel"
                    value={vesselId}
                    onChange={(e) => setVesselId(e.target.value)}
                    className="border-line-strong text-ink mt-1.5 min-h-11 w-full rounded-xl border bg-white px-3 text-sm"
                  >
                    {vessels.map((v) => (
                      <option key={v.id} value={v.id} disabled={!v.activeDriverId}>
                        {v.code} — {v.name} ({v.kind === "FERRY" ? "Transbordador" : "Lancha"} ·{" "}
                        {v.passengerCapacity} pax)
                        {!v.activeDriverId ? " — Sin chofer" : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="enqueue-destination" className="text-ink block text-sm font-bold">
                    Muelle de destino
                  </label>
                  <select
                    id="enqueue-destination"
                    value={destinationDockId}
                    onChange={(e) => setDestinationDockId(e.target.value)}
                    className="border-line-strong text-ink mt-1.5 min-h-11 w-full rounded-xl border bg-white px-3 text-sm"
                  >
                    {docks
                      .filter((d) => d.id !== selectedDockId)
                      .map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.code} — {d.name}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <button
                type="submit"
                disabled={isPending || !vesselId || !destinationDockId}
                className="bg-brand-accent hover:bg-brand min-h-11 cursor-pointer rounded-xl px-5 text-sm font-bold text-white disabled:opacity-50"
              >
                Agregar a la fila
              </button>
            </form>
          </section>
        </div>

        {/* Columna derecha: viajes en tránsito + lista de espera */}
        <aside className="flex flex-col gap-6 lg:col-span-5">
          {tripsSlot}

          <section className="border-line rounded-2xl border bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-heading text-ink text-lg font-bold">
                Lista de espera (sin cobro)
              </h2>
              <span className="bg-surface text-brand rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums">
                {waitlist.length} · sin cobro
              </span>
            </div>
            <p className="text-ink-muted mt-1 text-xs">
              Abordan primero en la siguiente embarcación; se cobra hasta abordar.
            </p>
            <form onSubmit={handleAddWaitlist} className="mt-3 flex gap-2">
              <input
                {...WAITLIST_LABEL_INPUT_PROPS}
                value={waitlistLabel}
                onChange={(e) => setWaitlistLabel(e.target.value)}
                placeholder="Nombre del pasajero"
                aria-label="Nombre del pasajero para lista de espera"
                className="border-line-strong text-ink min-h-11 flex-1 rounded-xl border bg-white px-3 text-sm"
              />
              <button
                type="submit"
                disabled={isPending || !waitlistLabel.trim()}
                className="bg-brand hover:bg-brand-hover min-h-11 cursor-pointer rounded-xl px-4 text-sm font-bold text-white disabled:opacity-50"
              >
                Registrar
              </button>
            </form>

            <ul className="divide-line mt-4 divide-y">
              {waitlist.length === 0 ? (
                <li className="text-ink-muted py-3 text-sm">
                  No hay pasajeros en lista de espera.
                </li>
              ) : (
                waitlist.map((entry, idx) => (
                  <li
                    key={entry.id}
                    className="flex items-center justify-between gap-2 py-2.5 text-sm"
                  >
                    <span className="text-ink font-semibold">
                      <span className="text-ink-muted mr-1.5 tabular-nums">{idx + 1}.</span>
                      {entry.label ?? entry.passengerId ?? "Pasajero"}
                    </span>
                    <span className="text-ink-muted text-xs tabular-nums">
                      {timeFormat.format(new Date(entry.createdAt))}
                    </span>
                  </li>
                ))
              )}
            </ul>
          </section>
        </aside>
      </div>

      {/* Herramientas operativas secundarias: servicio del muelle e incidentes */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section
          aria-label="Servicio del muelle"
          className="border-line space-y-4 rounded-2xl border bg-white p-5 shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="text-brand-accent size-5" aria-hidden="true" />
              <h2 className="font-heading text-ink text-lg font-bold">Servicio del muelle</h2>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                serviceSuspended
                  ? "bg-danger-bg text-danger-ink"
                  : extraServiceActive
                    ? "bg-sky-100 text-sky-900"
                    : serviceOpen
                      ? "bg-success-bg text-success-ink"
                      : "bg-warning-bg text-warning-ink"
              }`}
            >
              {serviceSuspended
                ? "Suspendido"
                : extraServiceActive
                  ? extraServiceEndsAtLabel
                    ? `Servicio extraordinario hasta ${extraServiceEndsAtLabel}`
                    : "Servicio extraordinario activo"
                  : serviceOpen
                    ? "Abierto"
                    : "Fuera de horario"}
            </span>
          </div>

          <p className="text-ink-muted text-xs">
            Los cambios de suspensión o servicio extraordinario requieren confirmación del otro
            muelle y se aplican a ambos al aceptarse.
          </p>

          {recentRejectedRequest && dismissedRejectId !== recentRejectedRequest.id && (
            <div
              role="status"
              className="bg-danger-bg/80 text-danger-ink flex flex-wrap items-start justify-between gap-3 rounded-xl border border-[#a32020]/30 p-3.5 text-xs"
            >
              <div className="space-y-0.5">
                <p className="font-bold">
                  Solicitud rechazada por {recentRejectedRequest.targetDockName}
                </p>
                <p>
                  {describeServiceRequestKind(
                    recentRejectedRequest.kind,
                    recentRejectedRequest.extraEndsAtLabel,
                  )}
                  {recentRejectedRequest.responseReason
                    ? ` — Motivo: ${recentRejectedRequest.responseReason}`
                    : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleDismissRecentRejection(recentRejectedRequest.id)}
                className="border-danger-ink/40 text-danger-ink min-h-9 cursor-pointer rounded-lg border bg-white px-3 text-xs font-bold hover:bg-red-50"
              >
                Entendido
              </button>
            </div>
          )}

          {outgoingPendingRequest ? (
            <div className="bg-warning-bg/70 text-warning-ink space-y-3 rounded-xl border border-amber-300 p-4 text-sm">
              <div className="space-y-1">
                <p className="font-heading font-bold">
                  Esperando respuesta de {outgoingPendingRequest.targetDockName}
                </p>
                <p className="text-xs">
                  Solicitaste{" "}
                  {describeServiceRequestKind(
                    outgoingPendingRequest.kind,
                    outgoingPendingRequest.extraEndsAtLabel,
                  )}
                  : {outgoingPendingRequest.reason}
                </p>
              </div>
              <button
                type="button"
                disabled={isPending}
                onClick={() => setConfirmWithdrawOpen(true)}
                className="border-warning-ink/40 text-warning-ink min-h-10 cursor-pointer rounded-xl border bg-white px-4 text-xs font-bold hover:bg-amber-50 disabled:opacity-50"
              >
                Retirar solicitud
              </button>
            </div>
          ) : serviceDraftKind ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!serviceReasonInput.trim()) return;
                setConfirmSendServiceOpen(true);
              }}
              className="bg-surface/60 space-y-3 rounded-xl p-4"
            >
              <p className="font-heading text-ink text-sm font-bold">
                {SERVICE_REQUEST_ACTION_LABEL[serviceDraftKind]}
              </p>

              {serviceDraftKind === "EXTRA_ON" && (
                <div>
                  <label
                    htmlFor="service-extra-ends-at"
                    className="text-ink block text-xs font-bold"
                  >
                    Hora de término (hora de México)
                  </label>
                  <input
                    id="service-extra-ends-at"
                    type="time"
                    required
                    value={serviceExtraEndsAtTime}
                    onChange={(e) => setServiceExtraEndsAtTime(e.target.value)}
                    className="border-line-strong text-ink mt-1 min-h-11 w-full rounded-xl border bg-white px-3 text-sm tabular-nums"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="service-request-reason"
                  className="text-ink block text-xs font-bold"
                >
                  Motivo
                </label>
                <input
                  id="service-request-reason"
                  type="text"
                  required
                  {...SHORT_REASON_INPUT_PROPS}
                  value={serviceReasonInput}
                  onChange={(e) => setServiceReasonInput(e.target.value)}
                  placeholder="Ej. Demanda extraordinaria o condiciones climáticas"
                  className="border-line-strong text-ink mt-1 min-h-11 w-full rounded-xl border bg-white px-3 text-sm"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={
                    isPending ||
                    !serviceReasonInput.trim() ||
                    (serviceDraftKind === "EXTRA_ON" && !serviceExtraEndsAtTime)
                  }
                  className="bg-brand hover:bg-brand-hover min-h-11 cursor-pointer rounded-xl px-4 text-sm font-bold text-white disabled:opacity-50"
                >
                  Enviar solicitud
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setServiceDraftKind(null);
                    setServiceReasonInput("");
                  }}
                  className="border-line-strong text-ink min-h-11 cursor-pointer rounded-xl border bg-white px-4 text-sm font-bold"
                >
                  Cancelar
                </button>
              </div>
            </form>
          ) : (
            <div className="flex flex-wrap gap-2">
              {!serviceSuspended ? (
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => {
                    setServiceDraftKind("SUSPEND");
                    setServiceReasonInput("");
                  }}
                  className="border-danger-ink/40 text-danger-ink hover:bg-danger-bg min-h-11 cursor-pointer rounded-xl border bg-white px-4 text-sm font-bold disabled:opacity-50"
                >
                  Solicitar suspensión
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => {
                    setServiceDraftKind("RESUME");
                    setServiceReasonInput("");
                  }}
                  className="bg-brand hover:bg-brand-hover min-h-11 cursor-pointer rounded-xl px-4 text-sm font-bold text-white disabled:opacity-50"
                >
                  Solicitar reanudación
                </button>
              )}

              {!extraServiceActive ? (
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => {
                    setServiceDraftKind("EXTRA_ON");
                    setServiceReasonInput("");
                  }}
                  className="border-line-strong text-ink hover:bg-surface min-h-11 cursor-pointer rounded-xl border bg-white px-4 text-sm font-bold disabled:opacity-50"
                >
                  Solicitar servicio extraordinario
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => {
                    setServiceDraftKind("EXTRA_OFF");
                    setServiceReasonInput("");
                  }}
                  className="border-line-strong text-ink hover:bg-surface min-h-11 cursor-pointer rounded-xl border bg-white px-4 text-sm font-bold disabled:opacity-50"
                >
                  Solicitar quitar servicio extraordinario
                </button>
              )}
            </div>
          )}
        </section>

        <section className="border-line rounded-2xl border bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2">
            <ShieldAlert className="text-danger-ink size-5" aria-hidden="true" />
            <h2 className="font-heading text-ink text-lg font-bold">Registrar incidente</h2>
          </div>
          <p className="text-ink-muted mt-1 text-xs">
            Reporta fallas o incidencias en embarcaciones o salidas (en fila, abordando o en cruce).
          </p>
          <form onSubmit={handleReportIncident} className="mt-4 space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="incident-vessel" className="text-ink block text-sm font-bold">
                  Embarcación
                </label>
                <select
                  id="incident-vessel"
                  value={incidentVesselId}
                  onChange={(e) => setIncidentVesselId(e.target.value)}
                  className="border-line-strong text-ink mt-1 min-h-11 w-full rounded-xl border bg-white px-3 text-sm"
                >
                  {vessels.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.code} — {v.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="incident-departure" className="text-ink block text-sm font-bold">
                  Salida afectada (opcional)
                </label>
                <select
                  id="incident-departure"
                  value={incidentDepartureId}
                  onChange={(e) => setIncidentDepartureId(e.target.value)}
                  className="border-line-strong text-ink mt-1 min-h-11 w-full rounded-xl border bg-white px-3 text-sm"
                >
                  <option value="">Sin salida asociada (solo informativo)</option>
                  {activeDepartures.map((dep) => (
                    <option key={dep.id} value={dep.id}>
                      {vesselMap.get(dep.vesselId)?.code ?? dep.vesselId} ({dep.status})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="incident-type" className="text-ink block text-sm font-bold">
                  Tipo
                </label>
                <input
                  id="incident-type"
                  {...INCIDENT_TYPE_INPUT_PROPS}
                  value={incidentType}
                  onChange={(e) => setIncidentType(e.target.value)}
                  className="border-line-strong text-ink mt-1 min-h-11 w-full rounded-xl border bg-white px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="incident-resolution" className="text-ink block text-sm font-bold">
                  Resolución
                </label>
                <select
                  id="incident-resolution"
                  value={incidentResolution}
                  onChange={(e) => setIncidentResolution(e.target.value as "REASSIGN" | "REFUND")}
                  className="border-line-strong text-ink mt-1 min-h-11 w-full rounded-xl border bg-white px-3 text-sm"
                >
                  <option value="REASSIGN">Reasignar a lista de espera</option>
                  <option value="REFUND">Reembolsar pasajes</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="incident-description" className="text-ink block text-sm font-bold">
                Descripción
              </label>
              <textarea
                id="incident-description"
                {...INCIDENT_DESCRIPTION_INPUT_PROPS}
                value={incidentDescription}
                onChange={(e) => setIncidentDescription(e.target.value)}
                rows={2}
                placeholder="Describe el incidente ocurrido"
                className="border-line-strong text-ink mt-1 w-full rounded-xl border bg-white px-3 py-2 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={isPending || !incidentVesselId || !incidentDescription.trim()}
              className="bg-brand hover:bg-brand-hover inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-4 text-sm font-bold text-white disabled:opacity-50"
            >
              <AlertTriangle className="size-4" aria-hidden="true" />
              Registrar incidente
            </button>
          </form>
        </section>
      </div>

      <ConfirmDialog
        open={confirmRejectOpen && rejectDraft !== null}
        title={
          rejectDraft?.type === "arrival"
            ? "¿Rechazar llegada de la embarcación?"
            : rejectDraft?.type === "seat-release"
              ? "¿Rechazar aviso de asiento libre?"
              : rejectDraft?.type === "queue-exit"
                ? "¿Rechazar solicitud de salir de la fila?"
                : "¿Rechazar solicitud de salida?"
        }
        description={
          rejectDraft?.type === "arrival"
            ? `Se retirará de la fila a ${rejectDraft.label} con el motivo: «${rejectReason.trim()}».`
            : rejectDraft?.type === "seat-release"
              ? `Se rechazará el aviso de asiento libre de ${rejectDraft.label} con el motivo: «${rejectReason.trim()}». El chofer verá este mensaje.`
              : rejectDraft?.type === "queue-exit"
                ? `Se rechazará la solicitud de salir de la fila de ${rejectDraft.label} con el motivo: «${rejectReason.trim()}». El chofer verá este mensaje.`
                : `Se rechazará la solicitud de salida de ${rejectDraft?.label ?? ""} con el motivo: «${rejectReason.trim()}». El chofer verá este mensaje.`
        }
        confirmLabel={
          rejectDraft?.type === "arrival"
            ? "Sí, no está"
            : rejectDraft?.type === "seat-release"
              ? "Sí, rechazar aviso"
              : rejectDraft?.type === "queue-exit"
                ? "Sí, rechazar solicitud"
                : "Sí, rechazar salida"
        }
        tone="danger"
        pending={isPending}
        onConfirm={executeReject}
        onCancel={() => setConfirmRejectOpen(false)}
      />

      <ConfirmDialog
        open={confirmSendServiceOpen && serviceDraftKind !== null}
        title={
          serviceDraftKind
            ? `¿${SERVICE_REQUEST_ACTION_LABEL[serviceDraftKind]}?`
            : "¿Enviar solicitud?"
        }
        description={`Se enviará al otro muelle con el motivo: «${serviceReasonInput.trim()}». Solo se aplicará a ambos muelles cuando el otro administrador la acepte.`}
        confirmLabel="Sí, enviar solicitud"
        tone={serviceDraftKind === "SUSPEND" ? "danger" : "default"}
        pending={isPending}
        onConfirm={executeSendServiceRequest}
        onCancel={() => setConfirmSendServiceOpen(false)}
      />

      <ConfirmDialog
        open={confirmWithdrawOpen && outgoingPendingRequest !== null}
        title="¿Retirar solicitud pendiente?"
        description="Se cancelará tu solicitud enviada al otro muelle y no se aplicará ningún cambio al servicio."
        confirmLabel="Sí, retirar"
        tone="danger"
        pending={isPending}
        onConfirm={executeWithdrawServiceRequest}
        onCancel={() => setConfirmWithdrawOpen(false)}
      />

      <ConfirmDialog
        open={acceptServiceTarget !== null}
        title="¿Aceptar solicitud del otro muelle?"
        description={
          acceptServiceTarget
            ? `${acceptServiceTarget.requestingDockName} solicita ${describeServiceRequestKind(acceptServiceTarget.kind, acceptServiceTarget.extraEndsAtLabel)} («${acceptServiceTarget.reason}»). Al aceptar, el cambio se aplicará a ambos muelles.`
            : ""
        }
        confirmLabel="Sí, aceptar y aplicar"
        tone={acceptServiceTarget?.kind === "SUSPEND" ? "danger" : "default"}
        pending={isPending}
        onConfirm={executeAcceptServiceRequest}
        onCancel={() => setAcceptServiceTarget(null)}
      />

      <ConfirmDialog
        open={confirmRejectServiceOpen && rejectServiceTarget !== null}
        title="¿Rechazar solicitud del otro muelle?"
        description={`Se rechazará la solicitud de ${rejectServiceTarget?.requestingDockName ?? ""} con el motivo: «${rejectServiceReason.trim()}». No se aplicará ningún cambio al servicio.`}
        confirmLabel="Sí, rechazar"
        tone="danger"
        pending={isPending}
        onConfirm={executeRejectServiceRequest}
        onCancel={() => setConfirmRejectServiceOpen(false)}
      />
    </div>
  );
}

function KindOperationPanel({
  title,
  vesselKind,
  boarding,
  queued,
  vesselMap,
  dockNameMap,
  isPending,
  serviceOpen,
  onCloseBoarding,
  onOpenNextBoarding,
  onMove,
}: {
  title: string;
  vesselKind: VesselKind;
  boarding: DepartureRecord | null;
  queued: DepartureRecord[];
  vesselMap: Map<string, EligibleVessel>;
  dockNameMap: Map<string, string>;
  isPending: boolean;
  serviceOpen: boolean;
  onCloseBoarding: (departureId: string) => void;
  onOpenNextBoarding: () => void;
  onMove: (index: number, delta: -1 | 1) => void;
}) {
  const occupancyPct =
    boarding && boarding.passengerCapacity > 0
      ? Math.min(100, Math.round((boarding.occupiedSeats / boarding.passengerCapacity) * 100))
      : 0;
  const hasConfirmedQueued = queued.some((d) => d.arrivalConfirmedAt !== null);

  return (
    <section
      aria-label={`Operación de ${title}`}
      className="border-line flex flex-col gap-4 rounded-2xl border bg-white p-5 shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Ship className="text-brand size-5" aria-hidden="true" />
          <h2 className="font-heading text-ink text-xl font-bold">{title}</h2>
        </div>
        {boarding ? (
          <span className="bg-success-bg text-success-ink rounded-full px-3 py-1 text-xs font-bold">
            Abordando
          </span>
        ) : (
          <span className="bg-surface text-ink-muted rounded-full px-3 py-1 text-xs font-bold">
            Sin abordaje
          </span>
        )}
      </div>

      {boarding ? (
        <div className="bg-surface/60 space-y-3 rounded-xl p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-heading text-ink text-base font-bold">
                {vesselMap.get(boarding.vesselId)?.code ?? boarding.vesselId} —{" "}
                {vesselMap.get(boarding.vesselId)?.name ?? "Embarcación"}
              </p>
              <p className="text-ink-muted text-xs">
                Rumbo a{" "}
                <strong className="text-ink">
                  {dockNameMap.get(boarding.destinationDockId) ?? boarding.destinationDockId}
                </strong>
                {boarding.boardingStartedAt
                  ? ` · desde ${timeFormat.format(new Date(boarding.boardingStartedAt))}`
                  : ""}
              </p>
            </div>
            <p className="font-heading text-ink text-2xl font-bold tabular-nums">
              {boarding.occupiedSeats}
              <span className="text-ink-muted text-sm font-semibold">
                /{boarding.passengerCapacity}
              </span>
            </p>
          </div>

          <div
            className="h-2.5 w-full overflow-hidden rounded-full bg-white"
            role="progressbar"
            aria-valuenow={boarding.occupiedSeats}
            aria-valuemin={0}
            aria-valuemax={boarding.passengerCapacity}
            aria-label={`Ocupación de ${title}`}
          >
            <div
              className="bg-brand-accent h-full rounded-full"
              style={{ width: `${occupancyPct}%` }}
            />
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              disabled={isPending}
              onClick={() => onCloseBoarding(boarding.id)}
              className="bg-brand hover:bg-brand-hover min-h-11 cursor-pointer rounded-xl px-4 text-sm font-bold text-white disabled:opacity-50"
            >
              Cerrar abordaje
            </button>
            <Link
              href={`/admin/operacion/${boarding.id}`}
              className="border-line-strong text-ink hover:bg-surface inline-flex min-h-11 items-center gap-1.5 rounded-xl border bg-white px-3.5 text-sm font-bold"
            >
              <Users className="size-4" aria-hidden="true" />
              Ver lista de pasajeros
            </Link>
            <Link
              href={`/admin/operacion/${boarding.id}`}
              className="border-danger-ink/40 text-danger-ink hover:bg-danger-bg inline-flex min-h-11 items-center gap-1.5 rounded-xl border bg-white px-3.5 text-sm font-bold"
            >
              <XCircle className="size-4" aria-hidden="true" />
              Cancelar salida
            </Link>
          </div>
        </div>
      ) : (
        <div className="bg-surface/60 flex flex-wrap items-center justify-between gap-3 rounded-xl p-4">
          <p className="text-ink-muted text-sm">
            No hay {vesselKind === "FERRY" ? "transbordador" : "lancha"} abordando ahora.
          </p>
          {hasConfirmedQueued && (
            <button
              type="button"
              disabled={isPending || !serviceOpen}
              onClick={onOpenNextBoarding}
              className="bg-brand-accent hover:bg-brand min-h-11 cursor-pointer rounded-xl px-4 text-sm font-bold text-white disabled:opacity-50"
            >
              Abrir abordaje
            </button>
          )}
        </div>
      )}

      <div className="border-line border-t pt-3">
        <div className="flex items-center justify-between">
          <h3 className="font-heading text-ink text-sm font-bold">Fila de {title.toLowerCase()}</h3>
          <span className="bg-surface text-ink-muted rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums">
            {queued.length}
          </span>
        </div>

        {queued.length === 0 ? (
          <p className="text-ink-muted mt-2 text-xs">
            No hay {title.toLowerCase()} en fila en este muelle.
          </p>
        ) : (
          <ul className="mt-2.5 space-y-2">
            {queued.map((item, idx) => {
              const unconfirmed = item.arrivalConfirmedAt === null;
              return (
                <li
                  key={item.id}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-sm ${
                    unconfirmed ? "border-amber-300 bg-amber-50/50" : "border-line bg-white"
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span className="bg-brand flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white tabular-nums">
                      {idx + 1}
                    </span>
                    <div>
                      <p className="text-ink font-bold">
                        {vesselMap.get(item.vesselId)?.code ?? item.vesselId} ·{" "}
                        {vesselMap.get(item.vesselId)?.name ?? "Embarcación"}
                      </p>
                      <p className="text-ink-muted text-xs">
                        → {dockNameMap.get(item.destinationDockId) ?? item.destinationDockId} ·{" "}
                        {item.passengerCapacity} lug.
                        {unconfirmed && (
                          <span className="bg-warning-bg text-warning-ink ml-1.5 rounded-full px-2 py-0.5 font-bold">
                            Por confirmar llegada
                          </span>
                        )}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={isPending || idx === 0}
                      onClick={() => onMove(idx, -1)}
                      aria-label={`Subir en la fila de ${title}`}
                      className="border-line-strong text-ink hover:bg-surface inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-lg border bg-white px-2.5 text-xs font-bold disabled:opacity-40"
                    >
                      <ArrowUp className="size-3.5" aria-hidden="true" />
                      Subir
                    </button>
                    <button
                      type="button"
                      disabled={isPending || idx === queued.length - 1}
                      onClick={() => onMove(idx, 1)}
                      aria-label={`Bajar en la fila de ${title}`}
                      className="border-line-strong text-ink hover:bg-surface inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-lg border bg-white px-2.5 text-xs font-bold disabled:opacity-40"
                    >
                      <ArrowDown className="size-3.5" aria-hidden="true" />
                      Bajar
                    </button>
                    <Link
                      href={`/admin/operacion/${item.id}`}
                      className="border-line text-ink hover:bg-surface inline-flex min-h-11 items-center rounded-lg border bg-white px-2.5 text-xs font-bold"
                    >
                      Detalle
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
