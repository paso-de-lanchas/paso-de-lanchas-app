"use client";

import { useState, useTransition } from "react";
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
}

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
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  const dockMap = new Map(docks.map((d) => [d.id, `${d.code} — ${d.name}`]));
  const vesselMap = new Map(vessels.map((v) => [v.id, v]));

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
      <div className="border-line flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-white p-4 shadow-xs">
        <div>
          <p className="text-ink/60 text-xs font-medium">Muelle de operación</p>
          <p className="text-ink text-base font-semibold">
            {dockMap.get(selectedDockId) ?? selectedDockId}
          </p>
          <p className="text-ink/70 mt-1 text-xs">
            Estado de horario:{" "}
            <span className="font-semibold">{serviceOpen ? "Abierto" : "Fuera de horario"}</span>
            {extraServiceActive ? " (Servicio extraordinario activo)" : ""}
            {!serviceOpen && serviceReason ? ` — ${serviceReason}` : ""}
          </p>
        </div>
        {!lockDock && docks.length > 1 && (
          <div className="flex items-center gap-2">
            {docks.map((d) => (
              <a
                key={d.id}
                href={`/admin/operacion?dockId=${d.id}`}
                className={`rounded-lg px-3 py-1.5 text-sm font-medium ${
                  d.id === selectedDockId
                    ? "bg-brand text-white"
                    : "bg-brand/10 text-ink hover:bg-brand/20"
                }`}
              >
                {d.code}
              </a>
            ))}
          </div>
        )}
      </div>

      {feedback && (
        <div
          className={`rounded-lg border px-4 py-3 text-sm ${
            feedback.ok ? "border-brand/30 bg-brand/10 text-ink" : "border-line bg-ink/5 text-ink"
          }`}
        >
          {feedback.text}
        </div>
      )}

      <section className="border-line rounded-xl border bg-white p-5 shadow-xs">
        <h2 className="text-ink text-lg font-semibold">Salida abordando actualmente</h2>
        {boarding ? (
          <div className="border-line bg-ink/5 mt-3 flex flex-wrap items-center justify-between gap-4 rounded-lg border p-4">
            <div className="space-y-1">
              <p className="text-ink font-medium">
                {vesselMap.get(boarding.vesselId)?.code ?? boarding.vesselId} —{" "}
                {vesselMap.get(boarding.vesselId)?.name ?? "Embarcación"}
              </p>
              <p className="text-ink/70 text-sm">
                Destino: {dockMap.get(boarding.destinationDockId) ?? boarding.destinationDockId}
              </p>
              <p className="text-ink/85 text-sm font-medium">
                Ocupación: {boarding.occupiedSeats} / {boarding.passengerCapacity} lugares
              </p>
              {boardingTimeout.overdue && (
                <p className="text-xs font-semibold text-amber-700">
                  Tiempo de abordaje excedido ({boardingTimeout.elapsedMinutes} /{" "}
                  {boardingTimeout.maxMinutes} min).
                </p>
              )}
            </div>
            <button
              type="button"
              disabled={isPending}
              onClick={() => handleCloseBoarding(boarding.id)}
              className="bg-brand rounded-lg px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
            >
              Cerrar abordaje
            </button>
          </div>
        ) : (
          <p className="text-ink/60 mt-2 text-sm">
            No hay ninguna embarcación abordando en este muelle.
          </p>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="border-line rounded-xl border bg-white p-5 shadow-xs">
          <h2 className="text-ink text-lg font-semibold">Formar embarcación en fila</h2>
          <form onSubmit={handleEnqueue} className="mt-4 space-y-4">
            <div>
              <label className="text-ink/85 block text-sm font-medium">
                Embarcación (activa con chofer asignado)
              </label>
              <select
                value={vesselId}
                onChange={(e) => setVesselId(e.target.value)}
                className="border-line text-ink mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm"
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
              <label className="text-ink/85 block text-sm font-medium">Muelle de destino</label>
              <select
                value={destinationDockId}
                onChange={(e) => setDestinationDockId(e.target.value)}
                className="border-line text-ink mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm"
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

            <button
              type="submit"
              disabled={isPending || !vesselId || !destinationDockId}
              className="bg-brand rounded-lg px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
            >
              Agregar a la fila
            </button>
          </form>

          <div className="border-line mt-6 border-t pt-4">
            <h3 className="text-ink text-sm font-semibold">
              Fila de espera de embarcaciones ({queued.length})
            </h3>
            {queued.length === 0 ? (
              <p className="text-ink/60 mt-2 text-sm">No hay embarcaciones en fila.</p>
            ) : (
              <ul className="divide-line mt-3 divide-y">
                {queued.map((item, idx) => (
                  <li key={item.id} className="flex items-center justify-between py-2.5 text-sm">
                    <div>
                      <span className="text-ink font-semibold">#{idx + 1}</span>{" "}
                      <span className="text-ink/90">
                        {vesselMap.get(item.vesselId)?.code ?? item.vesselId}
                      </span>{" "}
                      <span className="text-ink/60">
                        → {dockMap.get(item.destinationDockId) ?? item.destinationDockId}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isPending || idx === 0}
                        onClick={() => handleMove(idx, -1)}
                        className="border-line text-ink hover:bg-ink/5 rounded border px-2 py-1 text-xs disabled:opacity-40"
                      >
                        Subir
                      </button>
                      <button
                        type="button"
                        disabled={isPending || idx === queued.length - 1}
                        onClick={() => handleMove(idx, 1)}
                        className="border-line text-ink hover:bg-ink/5 rounded border px-2 py-1 text-xs disabled:opacity-40"
                      >
                        Bajar
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="border-line rounded-xl border bg-white p-5 shadow-xs">
          <h2 className="text-ink text-lg font-semibold">Lista de espera (sin cobro)</h2>
          <p className="text-ink/60 mt-1 text-xs">
            Registra pasajeros por referencia de nombre sin realizar cobros.
          </p>
          <form onSubmit={handleAddWaitlist} className="mt-4 flex gap-2">
            <input
              type="text"
              value={waitlistLabel}
              onChange={(e) => setWaitlistLabel(e.target.value)}
              placeholder="Nombre del pasajero"
              maxLength={80}
              className="border-line text-ink flex-1 rounded-lg border bg-white px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={isPending || !waitlistLabel.trim()}
              className="bg-brand rounded-lg px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
            >
              Registrar
            </button>
          </form>

          <ul className="divide-line mt-5 divide-y">
            {waitlist.length === 0 ? (
              <li className="text-ink/60 py-3 text-sm">No hay pasajeros en lista de espera.</li>
            ) : (
              waitlist.map((entry) => (
                <li key={entry.id} className="flex items-center justify-between py-2.5 text-sm">
                  <span className="text-ink/90 font-medium">
                    {entry.label ?? entry.passengerId ?? "Pasajero"}
                  </span>
                  <span className="bg-ink/5 text-ink/70 rounded px-2 py-0.5 text-xs">
                    {entry.status}
                  </span>
                </li>
              ))
            )}
          </ul>
        </section>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="border-line rounded-xl border bg-white p-5 shadow-xs">
          <h2 className="text-ink text-lg font-semibold">Servicio extraordinario</h2>
          <p className="text-ink/60 mt-1 text-xs">
            Permite abrir o cerrar operación fuera del horario regular indicando el motivo.
          </p>
          <form onSubmit={handleToggleExtraService} className="mt-4 space-y-3">
            <div>
              <label className="text-ink/85 block text-sm font-medium">Motivo</label>
              <input
                type="text"
                value={extraReason}
                onChange={(e) => setExtraReason(e.target.value)}
                placeholder="Ej. Demanda extraordinaria por evento"
                maxLength={300}
                className="border-line text-ink mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={isPending || !extraReason.trim()}
              className="bg-brand rounded-lg px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
            >
              {extraServiceActive
                ? "Deshabilitar servicio extraordinario"
                : "Habilitar servicio extraordinario"}
            </button>
          </form>
        </section>

        <section className="border-line rounded-xl border bg-white p-5 shadow-xs">
          <h2 className="text-ink text-lg font-semibold">Registrar incidente</h2>
          <p className="text-ink/60 mt-1 text-xs">
            Reporta fallas o incidencias en embarcaciones o salidas (en fila, abordando o en cruce).
          </p>
          <form onSubmit={handleReportIncident} className="mt-4 space-y-3">
            <div>
              <label className="text-ink/85 block text-sm font-medium">Embarcación</label>
              <select
                value={incidentVesselId}
                onChange={(e) => setIncidentVesselId(e.target.value)}
                className="border-line text-ink mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm"
              >
                {vessels.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.code} — {v.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-ink/85 block text-sm font-medium">
                Salida afectada (opcional)
              </label>
              <select
                value={incidentDepartureId}
                onChange={(e) => setIncidentDepartureId(e.target.value)}
                className="border-line text-ink mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm"
              >
                <option value="">Sin salida asociada (solo informativo)</option>
                {activeDepartures.map((dep) => (
                  <option key={dep.id} value={dep.id}>
                    {vesselMap.get(dep.vesselId)?.code ?? dep.vesselId} ({dep.status})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="text-ink/85 block text-sm font-medium">Tipo</label>
                <input
                  type="text"
                  value={incidentType}
                  onChange={(e) => setIncidentType(e.target.value)}
                  maxLength={40}
                  className="border-line text-ink mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-ink/85 block text-sm font-medium">Resolución</label>
                <select
                  value={incidentResolution}
                  onChange={(e) => setIncidentResolution(e.target.value as "REASSIGN" | "REFUND")}
                  className="border-line text-ink mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm"
                >
                  <option value="REASSIGN">Reasignar a lista de espera</option>
                  <option value="REFUND">Reembolsar pasajes</option>
                </select>
              </div>
            </div>

            <div>
              <label className="text-ink/85 block text-sm font-medium">Descripción</label>
              <textarea
                value={incidentDescription}
                onChange={(e) => setIncidentDescription(e.target.value)}
                rows={2}
                maxLength={500}
                placeholder="Describe el incidente ocurrido"
                className="border-line text-ink mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={isPending || !incidentVesselId || !incidentDescription.trim()}
              className="bg-brand rounded-lg px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
            >
              Registrar incidente
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
