"use client";

import Image from "next/image";
import { useActionState, useState, useTransition } from "react";

import type { AssignableVessel } from "@/application/drivers/ports";

import {
  assignDriverAction,
  unassignDriverAction,
  updateDriverAction,
  type DriverActionState,
} from "../actions";

export interface DriverDetailView {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  photoUrl: string | null;
  status: string;
  inTransitNow: boolean;
  tripsToday: number;
  activeAssignments: Array<{
    id: string;
    vesselId: string;
    vesselCode: string;
    vesselName: string;
    assignedAtLabel: string;
  }>;
  assignmentHistory: Array<{
    id: string;
    vesselId: string;
    vesselCode: string;
    vesselName: string;
    assignedAtLabel: string;
    unassignedAtLabel: string | null;
  }>;
  recentTrips: Array<{
    id: string;
    vesselCode: string;
    vesselName: string;
    originDockName: string;
    destinationDockName: string;
    occupiedSeats: number;
    status: string;
    departedAtLabel: string;
  }>;
}

const INITIAL_STATE: DriverActionState = { error: null, success: null };

interface DriverDetailClientProps {
  driver: DriverDetailView;
  vessels: AssignableVessel[];
}

export function DriverDetailClient({ driver, vessels }: DriverDetailClientProps) {
  const [profileState, profileAction, isSavingProfile] = useActionState(
    updateDriverAction.bind(null, driver.id),
    INITIAL_STATE,
  );
  const [assignState, assignAction, isAssigning] = useActionState(
    assignDriverAction.bind(null, driver.id),
    INITIAL_STATE,
  );
  const [unassignState, setUnassignState] = useState<DriverActionState>(INITIAL_STATE);
  const [isUnassigning, startUnassignTransition] = useTransition();

  const activeVesselIds = new Set(driver.activeAssignments.map((a) => a.vesselId));
  const availableVessels = vessels.filter(
    (v) => v.status === "ACTIVE" && !activeVesselIds.has(v.id),
  );

  function handleUnassign(assignmentId: string) {
    setUnassignState(INITIAL_STATE);
    startUnassignTransition(async () => {
      const result = await unassignDriverAction(driver.id, assignmentId);
      setUnassignState(result);
    });
  }

  return (
    <div className="grid items-start gap-6 lg:grid-cols-12">
      {/* Columna izquierda: Datos del chofer + Últimos viajes */}
      <div className="space-y-6 lg:col-span-6">
        <section className="border-line space-y-4 rounded-2xl border bg-white p-5 shadow-xs">
          <div className="flex items-center gap-3.5">
            {driver.photoUrl ? (
              <Image
                src={driver.photoUrl}
                alt={driver.fullName}
                width={56}
                height={56}
                unoptimized
                className="border-line size-14 shrink-0 rounded-full border object-cover"
              />
            ) : (
              <div className="bg-brand flex size-14 shrink-0 items-center justify-center rounded-full text-base font-bold text-white">
                {driver.fullName.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <h2 className="font-heading text-ink text-lg font-bold">Datos del chofer</h2>
              <p className="text-ink-muted truncate text-xs">{driver.email}</p>
            </div>
          </div>

          <form action={profileAction} className="space-y-4">
            <div>
              <label htmlFor="fullName" className="text-ink mb-1 block text-xs font-bold">
                Nombre completo
              </label>
              <input
                id="fullName"
                name="fullName"
                type="text"
                required
                defaultValue={driver.fullName}
                className="border-line-strong text-ink focus:border-brand focus:ring-brand/20 min-h-11 w-full rounded-xl border bg-white px-3 text-sm outline-none focus:ring-3"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="phone" className="text-ink mb-1 block text-xs font-bold">
                  Teléfono
                </label>
                <input
                  id="phone"
                  name="phone"
                  type="text"
                  defaultValue={driver.phone ?? ""}
                  placeholder="Ej. 9211234567"
                  className="border-line-strong text-ink focus:border-brand focus:ring-brand/20 min-h-11 w-full rounded-xl border bg-white px-3 text-sm outline-none focus:ring-3"
                />
              </div>

              <div>
                <label htmlFor="photoUrl" className="text-ink mb-1 block text-xs font-bold">
                  URL de fotografía
                </label>
                <input
                  id="photoUrl"
                  name="photoUrl"
                  type="text"
                  defaultValue={driver.photoUrl ?? ""}
                  placeholder="https://… o /images/chofer.jpg"
                  className="border-line-strong text-ink focus:border-brand focus:ring-brand/20 min-h-11 w-full rounded-xl border bg-white px-3 text-sm outline-none focus:ring-3"
                />
              </div>
            </div>

            {profileState.error ? (
              <p
                role="alert"
                className="bg-danger-bg text-danger-ink rounded-xl px-3 py-2 text-xs font-semibold"
              >
                {profileState.error}
              </p>
            ) : null}

            {profileState.success ? (
              <p
                role="status"
                className="bg-success-bg text-success-ink rounded-xl px-3 py-2 text-xs font-semibold"
              >
                {profileState.success}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={isSavingProfile}
              className="pressable bg-brand hover:bg-brand-hover min-h-11 cursor-pointer rounded-xl px-5 text-sm font-bold text-white disabled:opacity-60"
            >
              {isSavingProfile ? "Guardando…" : "Guardar cambios"}
            </button>
          </form>
        </section>

        {/* Historial de últimos viajes */}
        <section
          aria-label="Últimos viajes del chofer"
          className="border-line space-y-3 rounded-2xl border bg-white p-5 shadow-xs"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-heading text-ink text-lg font-bold">Últimos viajes</h2>
            <span className="bg-surface text-ink-muted rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums">
              {driver.tripsToday} hoy
            </span>
          </div>

          {driver.recentTrips.length === 0 ? (
            <p className="text-ink-muted text-sm">
              Este chofer aún no tiene viajes registrados en el historial.
            </p>
          ) : (
            <ul className="divide-line divide-y text-sm">
              {driver.recentTrips.map((trip) => (
                <li
                  key={trip.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="text-ink font-semibold">
                      {trip.originDockName} → {trip.destinationDockName}
                    </p>
                    <p className="text-ink-muted text-xs">
                      {trip.departedAtLabel} · {trip.vesselCode} ({trip.vesselName})
                    </p>
                  </div>
                  <div className="flex items-center gap-2 text-right">
                    {trip.status === "IN_TRANSIT" && (
                      <span className="bg-brand-accent rounded-full px-2 py-0.5 text-[11px] font-bold text-white">
                        En tránsito
                      </span>
                    )}
                    <span className="text-ink text-xs font-bold tabular-nums">
                      {trip.occupiedSeats} pasajeros
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Columna derecha: Asignar / retirar embarcación + historial de asignaciones */}
      <section className="border-line space-y-5 rounded-2xl border bg-white p-5 shadow-xs lg:col-span-6">
        <div>
          <h2 className="font-heading text-ink text-lg font-bold">Embarcaciones asignadas</h2>
          <p className="text-ink-muted text-xs">
            Solo se pueden asignar embarcaciones activas. Un chofer no puede tener dos viajes en
            tránsito al mismo tiempo.
          </p>
        </div>

        <form action={assignAction} className="flex flex-wrap items-end gap-3">
          <div className="min-w-[220px] flex-1">
            <label htmlFor="vesselId" className="text-ink mb-1 block text-xs font-bold">
              Embarcación activa
            </label>
            <select
              id="vesselId"
              name="vesselId"
              defaultValue=""
              className="border-line-strong text-ink focus:border-brand min-h-11 w-full rounded-xl border bg-white px-3 text-sm outline-none"
            >
              <option value="" disabled>
                Selecciona una embarcación…
              </option>
              {availableVessels.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.code} — {v.name}
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            disabled={isAssigning || availableVessels.length === 0}
            className="pressable bg-brand hover:bg-brand-hover min-h-11 cursor-pointer rounded-xl px-4 text-sm font-bold text-white disabled:opacity-60"
          >
            {isAssigning ? "Asignando…" : "Asignar"}
          </button>
        </form>

        {assignState.error ? (
          <p
            role="alert"
            className="bg-danger-bg text-danger-ink rounded-xl px-3 py-2 text-xs font-semibold"
          >
            {assignState.error}
          </p>
        ) : null}

        {assignState.success ? (
          <p
            role="status"
            className="bg-success-bg text-success-ink rounded-xl px-3 py-2 text-xs font-semibold"
          >
            {assignState.success}
          </p>
        ) : null}

        {unassignState.error ? (
          <p
            role="alert"
            className="bg-danger-bg text-danger-ink rounded-xl px-3 py-2 text-xs font-semibold"
          >
            {unassignState.error}
          </p>
        ) : null}

        {unassignState.success ? (
          <p
            role="status"
            className="bg-success-bg text-success-ink rounded-xl px-3 py-2 text-xs font-semibold"
          >
            {unassignState.success}
          </p>
        ) : null}

        <div className="space-y-2">
          <h3 className="text-ink-muted text-xs font-bold uppercase">Historial de asignaciones</h3>
          {driver.assignmentHistory.length === 0 ? (
            <p className="text-ink-muted text-sm">Sin asignaciones registradas.</p>
          ) : (
            <ul className="divide-line divide-y text-xs">
              {driver.assignmentHistory.map((item) => {
                const isActive = item.unassignedAtLabel === null;
                return (
                  <li key={item.id} className="flex items-center justify-between gap-2 py-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-ink text-sm font-bold">
                          {item.vesselCode} · {item.vesselName}
                        </span>
                        {isActive && (
                          <span className="bg-success-bg text-success-ink rounded-full px-2 py-0.5 text-[11px] font-bold">
                            Activa
                          </span>
                        )}
                      </div>
                      <p className="text-ink-muted mt-0.5">
                        Alta: {item.assignedAtLabel}
                        {item.unassignedAtLabel ? ` · Baja: ${item.unassignedAtLabel}` : ""}
                      </p>
                    </div>
                    {isActive ? (
                      <button
                        type="button"
                        disabled={isUnassigning}
                        onClick={() => handleUnassign(item.id)}
                        className="pressable bg-danger-bg text-danger-ink cursor-pointer rounded-xl border border-red-300 px-3 py-1.5 font-bold hover:bg-red-100 disabled:opacity-50"
                      >
                        Retirar
                      </button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
