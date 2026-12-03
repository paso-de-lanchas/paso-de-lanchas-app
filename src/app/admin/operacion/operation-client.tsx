"use client";

import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Clock,
  ShieldAlert,
  Users,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { type ReactNode, useState, useTransition } from "react";

import type {
  DepartureRecord,
  DockSummary,
  EligibleVessel,
  WaitlistEntryRecord,
} from "@/application/departures/ports";

import {
  addToWaitlistAction,
  closeBoardingAction,
  enqueueDepartureAction,
  reorderQueueAction,
  reportIncidentAction,
  setExtraServiceAction,
} from "./actions";

interface OperationClientProps {
  docks: DockSummary[];
  selectedDockId: string;
  lockDock: boolean;
  vessels: EligibleVessel[];
  boarding: DepartureRecord | null;
  queued: DepartureRecord[];
  waitlist: WaitlistEntryRecord[];
  activeDepartures?: DepartureRecord[];
  serviceOpen?: boolean;
  serviceReason?: string | null;
  extraServiceActive?: boolean;
  boardingTimeout?: {
    overdue: boolean;
    elapsedMinutes: number;
    maxMinutes: number;
  };
  tripsSlot?: ReactNode;
}

const timeFormat = new Intl.DateTimeFormat("es-MX", {
  timeZone: "America/Mexico_City",
  hour: "2-digit",
  minute: "2-digit",
});

export function OperationClient({
  docks,
  selectedDockId,
  lockDock,
  vessels,
  boarding,
  queued,
  waitlist,
  activeDepartures = [],
  serviceOpen = true,
  serviceReason = null,
  extraServiceActive = false,
  boardingTimeout = { overdue: false, elapsedMinutes: 0, maxMinutes: 20 },
  tripsSlot,
}: OperationClientProps) {
  const [vesselId, setVesselId] = useState(vessels[0]?.id ?? "");
  const defaultDest = docks.find((d) => d.id !== selectedDockId)?.id ?? docks[0]?.id ?? "";
  const [destinationDockId, setDestinationDockId] = useState(defaultDest);
  const [waitlistLabel, setWaitlistLabel] = useState("");
  const [extraReason, setExtraReason] = useState("");
  const [incidentVesselId, setIncidentVesselId] = useState(vessels[0]?.id ?? "");
  const [incidentDepartureId, setIncidentDepartureId] = useState("");
  const [incidentType, setIncidentType] = useState("FALLA_MECANICA");
  const [incidentDescription, setIncidentDescription] = useState("");
  const [incidentResolution, setIncidentResolution] = useState<"REASSIGN" | "REFUND">("REASSIGN");
  const [dismissedTimeout, setDismissedTimeout] = useState(false);
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  const dockMap = new Map(docks.map((d) => [d.id, `${d.code} — ${d.name}`]));
  const dockNameMap = new Map(docks.map((d) => [d.id, d.name]));
  const vesselMap = new Map(vessels.map((v) => [v.id, v]));

  const occupancyPct =
    boarding && boarding.passengerCapacity > 0
      ? Math.min(100, Math.round((boarding.occupiedSeats / boarding.passengerCapacity) * 100))
      : 0;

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

  function handleMove(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= queued.length) return;
    const next = [...queued];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    startTransition(async () => {
      const res = await reorderQueueAction({
        dockId: selectedDockId,
        orderedDepartureIds: next.map((d) => d.id),
      });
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

  function handleToggleExtraService(e: React.FormEvent) {
    e.preventDefault();
    if (!extraReason.trim()) return;
    startTransition(async () => {
      const res = await setExtraServiceAction({
        dockId: selectedDockId,
        enabled: !extraServiceActive,
        reason: extraReason.trim(),
      });
      if (res.ok) setExtraReason("");
      setFeedback({ ok: res.ok, text: res.message });
    });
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
                className={`min-h-10 rounded-xl px-4 py-2 text-sm font-bold ${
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

      {/* Aviso de tiempo de abordaje excedido */}
      {boarding && boardingTimeout.overdue && !dismissedTimeout && (
        <div
          role="alert"
          className="bg-warning-bg text-warning-ink flex flex-wrap items-center justify-between gap-4 rounded-2xl border-2 border-[#9a5b00] p-4"
        >
          <div className="flex items-start gap-3">
            <Clock className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-heading text-base font-bold">
                {vesselMap.get(boarding.vesselId)?.name ?? "La embarcación"} lleva{" "}
                <span className="tabular-nums">{boardingTimeout.elapsedMinutes} min</span> abordando
                con{" "}
                <span className="tabular-nums">
                  {boarding.occupiedSeats}/{boarding.passengerCapacity}
                </span>{" "}
                lugares (máximo configurado: {boardingTimeout.maxMinutes} min)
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
              onClick={() => handleCloseBoarding(boarding.id)}
              className="bg-brand hover:bg-brand-hover min-h-10 cursor-pointer rounded-xl px-4 text-sm font-bold text-white disabled:opacity-50"
            >
              Cerrar abordaje ahora
            </button>
            <button
              type="button"
              onClick={() => setDismissedTimeout(true)}
              className="min-h-10 cursor-pointer rounded-xl border border-[#9a5b00] bg-white px-4 text-sm font-bold text-[#5c3900]"
            >
              Seguir esperando
            </button>
          </div>
        </div>
      )}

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

      {/* Grid principal: izquierda = Salida actual + Formar en fila; derecha = Viajes + Lista de espera */}
      <div className="grid items-start gap-6 lg:grid-cols-12">
        <div className="flex flex-col gap-6 lg:col-span-7">
          <section className="border-line rounded-2xl border bg-white p-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-heading text-ink text-xl font-bold">
                Salida abordando actualmente
              </h2>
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
              <div className="mt-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="font-heading text-ink text-lg font-bold">
                      {vesselMap.get(boarding.vesselId)?.code ?? boarding.vesselId} —{" "}
                      {vesselMap.get(boarding.vesselId)?.name ?? "Embarcación"}
                    </p>
                    <p className="text-ink-muted text-sm">
                      Rumbo a{" "}
                      <strong className="text-ink">
                        {dockNameMap.get(boarding.destinationDockId) ?? boarding.destinationDockId}
                      </strong>
                      {boarding.boardingStartedAt
                        ? ` · abordando desde ${timeFormat.format(new Date(boarding.boardingStartedAt))}`
                        : ""}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-heading text-ink text-3xl font-bold tabular-nums">
                      {boarding.occupiedSeats}
                      <span className="text-ink-muted text-base font-semibold">
                        {" "}
                        / {boarding.passengerCapacity} lugares
                      </span>
                    </p>
                  </div>
                </div>

                <div
                  className="bg-surface h-3 w-full overflow-hidden rounded-full"
                  role="progressbar"
                  aria-valuenow={boarding.occupiedSeats}
                  aria-valuemin={0}
                  aria-valuemax={boarding.passengerCapacity}
                  aria-label="Ocupación de la salida abordando"
                >
                  <div
                    className="bg-brand-accent h-full rounded-full"
                    style={{ width: `${occupancyPct}%` }}
                  />
                </div>

                <div className="flex flex-wrap gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => handleCloseBoarding(boarding.id)}
                    className="bg-brand hover:bg-brand-hover min-h-11 cursor-pointer rounded-xl px-4 text-sm font-bold text-white disabled:opacity-50"
                  >
                    Cerrar abordaje
                  </button>
                  <Link
                    href={`/admin/operacion/${boarding.id}`}
                    className="border-line-strong text-ink hover:bg-surface inline-flex min-h-11 items-center gap-2 rounded-xl border bg-white px-4 text-sm font-bold"
                  >
                    <Users className="size-4" aria-hidden="true" />
                    Ver lista de pasajeros
                  </Link>
                  <Link
                    href={`/admin/operacion/${boarding.id}`}
                    className="border-danger-ink/40 text-danger-ink hover:bg-danger-bg inline-flex min-h-11 items-center gap-1.5 rounded-xl border bg-white px-4 text-sm font-bold"
                  >
                    <XCircle className="size-4" aria-hidden="true" />
                    Cancelar salida
                  </Link>
                </div>
              </div>
            ) : (
              <p className="text-ink-muted mt-3 text-sm">
                No hay ninguna embarcación abordando en este muelle. Forma una embarcación en la
                fila para iniciar.
              </p>
            )}
          </section>

          <section className="border-line rounded-2xl border bg-white p-5 shadow-xs">
            <h2 className="font-heading text-ink text-xl font-bold">Formar embarcación en fila</h2>
            <p className="text-ink-muted mt-0.5 text-xs">
              La primera embarcación de la fila pasa automáticamente a abordar cuando no haya otra
              cargando.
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
                        {v.code} — {v.name} ({v.passengerCapacity} pax)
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

            <div className="border-line mt-6 border-t pt-4">
              <div className="flex items-center justify-between">
                <h3 className="font-heading text-ink text-base font-bold">
                  Fila de embarcaciones en este muelle
                </h3>
                <span className="bg-surface text-ink-muted rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums">
                  {queued.length}
                </span>
              </div>
              {queued.length === 0 ? (
                <p className="text-ink-muted mt-2 text-sm">No hay embarcaciones en fila.</p>
              ) : (
                <ul className="mt-3 space-y-2.5">
                  {queued.map((item, idx) => (
                    <li
                      key={item.id}
                      className="border-line flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 text-sm"
                    >
                      <div className="flex items-center gap-3">
                        <span className="bg-brand flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white tabular-nums">
                          {idx + 1}
                        </span>
                        <div>
                          <p className="text-ink font-bold">
                            {vesselMap.get(item.vesselId)?.code ?? item.vesselId} ·{" "}
                            {vesselMap.get(item.vesselId)?.name ?? "Embarcación"}
                          </p>
                          <p className="text-ink-muted text-xs">
                            → {dockNameMap.get(item.destinationDockId) ?? item.destinationDockId} ·{" "}
                            {item.passengerCapacity} lugares
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isPending || idx === 0}
                          onClick={() => handleMove(idx, -1)}
                          aria-label="Subir en la fila"
                          className="border-line-strong text-ink hover:bg-surface inline-flex min-h-10 cursor-pointer items-center gap-1 rounded-lg border bg-white px-2.5 text-xs font-bold disabled:opacity-40"
                        >
                          <ArrowUp className="size-3.5" aria-hidden="true" />
                          Subir
                        </button>
                        <button
                          type="button"
                          disabled={isPending || idx === queued.length - 1}
                          onClick={() => handleMove(idx, 1)}
                          aria-label="Bajar en la fila"
                          className="border-line-strong text-ink hover:bg-surface inline-flex min-h-10 cursor-pointer items-center gap-1 rounded-lg border bg-white px-2.5 text-xs font-bold disabled:opacity-40"
                        >
                          <ArrowDown className="size-3.5" aria-hidden="true" />
                          Bajar
                        </button>
                        <Link
                          href={`/admin/operacion/${item.id}`}
                          className="border-line text-ink hover:bg-surface inline-flex min-h-10 items-center rounded-lg border bg-white px-2.5 text-xs font-bold"
                        >
                          Detalle
                        </Link>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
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
                type="text"
                value={waitlistLabel}
                onChange={(e) => setWaitlistLabel(e.target.value)}
                placeholder="Nombre del pasajero"
                aria-label="Nombre del pasajero para lista de espera"
                maxLength={80}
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

      {/* Herramientas operativas secundarias: servicio extraordinario e incidentes */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="border-line rounded-2xl border bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2">
            <Clock className="text-brand-accent size-5" aria-hidden="true" />
            <h2 className="font-heading text-ink text-lg font-bold">Servicio extraordinario</h2>
          </div>
          <p className="text-ink-muted mt-1 text-xs">
            Permite abrir o cerrar operación fuera del horario regular indicando el motivo.
          </p>
          <form onSubmit={handleToggleExtraService} className="mt-4 space-y-3">
            <div>
              <label htmlFor="extra-service-reason" className="text-ink block text-sm font-bold">
                Motivo
              </label>
              <input
                id="extra-service-reason"
                type="text"
                value={extraReason}
                onChange={(e) => setExtraReason(e.target.value)}
                placeholder="Ej. Demanda extraordinaria por evento"
                maxLength={300}
                className="border-line-strong text-ink mt-1 min-h-11 w-full rounded-xl border bg-white px-3 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={isPending || !extraReason.trim()}
              className="bg-brand hover:bg-brand-hover min-h-11 cursor-pointer rounded-xl px-4 text-sm font-bold text-white disabled:opacity-50"
            >
              {extraServiceActive
                ? "Deshabilitar servicio extraordinario"
                : "Habilitar servicio extraordinario"}
            </button>
          </form>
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
                  type="text"
                  value={incidentType}
                  onChange={(e) => setIncidentType(e.target.value)}
                  maxLength={40}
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
                value={incidentDescription}
                onChange={(e) => setIncidentDescription(e.target.value)}
                rows={2}
                maxLength={500}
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
    </div>
  );
}
