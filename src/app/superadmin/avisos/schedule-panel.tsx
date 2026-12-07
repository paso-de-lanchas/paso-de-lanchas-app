"use client";

import { AlertTriangle, Clock, Sparkles } from "lucide-react";
import Link from "next/link";
import { useActionState } from "react";

import type { DockOption } from "@/application/announcements/ports";
import { SHORT_REASON_INPUT_PROPS } from "@/domain/shared/input-limits";

import {
  type AnnouncementActionState,
  toggleExtraServiceAction,
  toggleServiceSuspensionAction,
  updateServiceHoursAction,
} from "./actions";

export interface ServiceHourDayView {
  weekday: number;
  label: string;
  opensAt: string;
  closesAt: string;
}

export interface ActiveOverrideView {
  id: string;
  type: "SUSPENSION" | "EXTRA_SERVICE";
  reason: string;
  startsAtLabel: string;
}

interface SchedulePanelProps {
  docks: DockOption[];
  dockId: string | null;
  dockName: string | null;
  days: ServiceHourDayView[];
  activeSuspension: ActiveOverrideView | null;
  activeExtraService: ActiveOverrideView | null;
}

const INITIAL_STATE: AnnouncementActionState = { status: "idle" };

export function SchedulePanel({
  docks,
  dockId,
  dockName,
  days,
  activeSuspension,
  activeExtraService,
}: SchedulePanelProps) {
  const [hoursState, hoursAction, isSavingHours] = useActionState(
    updateServiceHoursAction,
    INITIAL_STATE,
  );
  const [suspensionState, suspensionAction, isUpdatingSuspension] = useActionState(
    toggleServiceSuspensionAction,
    INITIAL_STATE,
  );
  const [extraState, extraAction, isUpdatingExtra] = useActionState(
    toggleExtraServiceAction,
    INITIAL_STATE,
  );

  if (!dockId || !dockName) {
    return (
      <section
        aria-label="Horario de servicio"
        className="border-line rounded-2xl border bg-white p-5 shadow-xs"
      >
        <h2 className="font-heading text-ink text-lg font-bold">Horario de servicio</h2>
        <p className="text-ink-muted mt-1 text-sm">No hay muelles configurados en el sistema.</p>
      </section>
    );
  }

  return (
    <div className="space-y-5">
      {/* Selector de muelle para horario, suspensión y servicio extraordinario */}
      {docks.length > 0 && (
        <nav
          aria-label="Muelle para horario y operación"
          className="border-line rounded-2xl border bg-white p-3.5 shadow-xs"
        >
          <p className="text-ink-muted mb-2 text-[11px] font-bold tracking-wider uppercase">
            Muelle seleccionado
          </p>
          <div className="grid grid-cols-2 gap-2">
            {docks.map((dock) => {
              const selected = dock.id === dockId;
              return (
                <Link
                  key={dock.id}
                  href={`/superadmin/avisos?muelle=${dock.id}`}
                  aria-current={selected ? "page" : undefined}
                  className={
                    "pressable inline-flex min-h-11 items-center justify-center rounded-xl border px-3 text-center text-sm font-bold transition-colors duration-150 " +
                    (selected
                      ? "border-brand bg-brand text-white shadow-xs"
                      : "border-line-strong text-ink hover:bg-surface bg-white")
                  }
                >
                  {dock.name}
                </Link>
              );
            })}
          </div>
        </nav>
      )}

      {/* Alerta de suspensión activa */}
      {activeSuspension && (
        <div
          role="alert"
          className="bg-danger-bg text-danger-ink space-y-3 rounded-2xl border-2 border-[#a32020] p-4"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-heading text-base font-bold">
                Servicio suspendido · Muelle {dockName}
              </p>
              <p className="mt-0.5 text-sm">
                {activeSuspension.reason} · desde {activeSuspension.startsAtLabel}. Los abordajes
                están bloqueados y los pasajeros ven el aviso.
              </p>
            </div>
          </div>

          <form action={suspensionAction} className="flex flex-wrap items-center gap-2">
            <input type="hidden" name="dockId" value={dockId} />
            <input type="hidden" name="suspended" value="false" />
            <input
              type="hidden"
              name="reason"
              value={`Condiciones normalizadas en Muelle ${dockName}`}
            />
            <button
              type="submit"
              disabled={isUpdatingSuspension}
              className="pressable min-h-10 cursor-pointer rounded-xl bg-[#a32020] px-4 text-sm font-bold text-white hover:bg-[#841818] disabled:opacity-60"
            >
              {isUpdatingSuspension ? "Reanudando…" : "Reanudar servicio"}
            </button>
          </form>
        </div>
      )}

      {/* Alerta de servicio extraordinario activo */}
      {activeExtraService && (
        <div className="bg-warning-bg text-warning-ink space-y-2.5 rounded-2xl border border-amber-300 p-4">
          <div className="flex items-start gap-2">
            <Sparkles className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <div>
              <p className="text-sm font-bold">
                Servicio extraordinario activo · Muelle {dockName}
              </p>
              <p className="text-xs">
                {activeExtraService.reason} · desde {activeExtraService.startsAtLabel}
              </p>
            </div>
          </div>
          <form action={extraAction}>
            <input type="hidden" name="dockId" value={dockId} />
            <input type="hidden" name="enabled" value="false" />
            <input
              type="hidden"
              name="reason"
              value={`Cierre de servicio extraordinario en Muelle ${dockName}`}
            />
            <button
              type="submit"
              disabled={isUpdatingExtra}
              className="border-warning-ink/30 text-warning-ink min-h-9 cursor-pointer rounded-xl border bg-white px-3 text-xs font-bold hover:bg-amber-50 disabled:opacity-60"
            >
              {isUpdatingExtra ? "Desactivando…" : "Desactivar servicio extraordinario"}
            </button>
          </form>
        </div>
      )}

      {/* Horario semanal por muelle */}
      <section
        aria-label="Horario semanal de servicio"
        className="border-line space-y-4 rounded-2xl border bg-white p-5 shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-heading text-ink flex items-center gap-2 text-lg font-bold">
              <Clock className="text-brand-accent size-4" aria-hidden="true" />
              Horario de servicio
            </h2>
            <p className="text-ink-muted text-xs">Muelle {dockName} · hora de México</p>
          </div>
          <span className="bg-brand-accent/10 text-brand rounded-full px-3 py-1 text-xs font-bold">
            {dockName}
          </span>
        </div>

        {hoursState.status === "error" && hoursState.message && (
          <p
            role="alert"
            className="bg-danger-bg text-danger-ink rounded-xl border border-red-300 px-3 py-2 text-xs font-semibold"
          >
            {hoursState.message}
          </p>
        )}
        {hoursState.status === "success" && hoursState.message && (
          <p
            role="status"
            className="bg-success-bg text-success-ink rounded-xl border border-emerald-300 px-3 py-2 text-xs font-semibold"
          >
            {hoursState.message}
          </p>
        )}

        <form action={hoursAction} className="space-y-3">
          <input type="hidden" name="dockId" value={dockId} />
          <div className="text-ink-muted grid grid-cols-[105px_1fr_1fr] gap-2 text-xs font-bold uppercase">
            <span>Día</span>
            <span>Abre</span>
            <span>Cierra</span>
          </div>
          <div key={dockId} className="space-y-2">
            {days.map((day) => (
              <div key={day.weekday} className="grid grid-cols-[105px_1fr_1fr] items-center gap-2">
                <span className="text-ink text-sm font-bold">{day.label}</span>
                <input
                  aria-label={`Abre ${day.label}`}
                  name={`opensAt_${day.weekday}`}
                  type="time"
                  required
                  defaultValue={day.opensAt}
                  className="border-line-strong text-ink focus:border-brand min-h-10 rounded-xl border bg-white px-2.5 text-sm font-semibold tabular-nums outline-none"
                />
                <input
                  aria-label={`Cierra ${day.label}`}
                  name={`closesAt_${day.weekday}`}
                  type="time"
                  required
                  defaultValue={day.closesAt}
                  className="border-line-strong text-ink focus:border-brand min-h-10 rounded-xl border bg-white px-2.5 text-sm font-semibold tabular-nums outline-none"
                />
              </div>
            ))}
          </div>

          <button
            type="submit"
            disabled={isSavingHours}
            className="pressable bg-brand hover:bg-brand-hover min-h-11 w-full cursor-pointer rounded-xl px-4 text-sm font-bold text-white disabled:opacity-60"
          >
            {isSavingHours ? "Guardando horario…" : "Guardar horario"}
          </button>
        </form>
      </section>

      {/* Suspensión por clima / emergencia */}
      {!activeSuspension && (
        <section
          aria-label="Suspender servicio del muelle"
          className="border-line space-y-3 rounded-2xl border bg-white p-5 shadow-xs"
        >
          <div>
            <h2 className="font-heading text-ink text-base font-bold">
              Suspender servicio · Muelle {dockName}
            </h2>
            <p className="text-ink-muted mt-0.5 text-xs">
              Bloquea el abordaje en Muelle {dockName} y muestra una alerta automática a los
              pasajeros.
            </p>
          </div>

          {suspensionState.status === "error" && suspensionState.message && (
            <p
              role="alert"
              className="bg-danger-bg text-danger-ink rounded-xl px-3 py-2 text-xs font-semibold"
            >
              {suspensionState.message}
            </p>
          )}
          {suspensionState.status === "success" && suspensionState.message && (
            <p
              role="status"
              className="bg-success-bg text-success-ink rounded-xl px-3 py-2 text-xs font-semibold"
            >
              {suspensionState.message}
            </p>
          )}

          <form action={suspensionAction} className="space-y-3">
            <input type="hidden" name="dockId" value={dockId} />
            <input type="hidden" name="suspended" value="true" />
            <div>
              <label htmlFor="suspension-reason" className="text-ink mb-1 block text-xs font-bold">
                Motivo de la suspensión
              </label>
              <input
                id="suspension-reason"
                name="reason"
                type="text"
                required
                {...SHORT_REASON_INPUT_PROPS}
                placeholder="Ej. Clima (viento del norte y oleaje alto)"
                className="border-line-strong text-ink focus:border-brand min-h-10 w-full rounded-xl border bg-white px-3 text-sm outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={isUpdatingSuspension}
              className="pressable min-h-10 cursor-pointer rounded-xl border border-[#a32020] bg-white px-4 text-sm font-bold text-[#a32020] hover:bg-red-50 disabled:opacity-60"
            >
              {isUpdatingSuspension ? "Suspendiendo…" : "Suspender servicio"}
            </button>
          </form>
        </section>
      )}

      {/* Servicio extraordinario */}
      {!activeExtraService && (
        <section
          aria-label="Servicio extraordinario"
          className="border-line space-y-3 rounded-2xl border bg-white p-5 shadow-xs"
        >
          <h2 className="font-heading text-ink text-base font-bold">
            Servicio extraordinario · Muelle {dockName}
          </h2>
          <p className="text-ink-muted text-xs">
            Permite abrir salidas y abordar fuera del horario regular de Muelle {dockName}.
          </p>

          {extraState.status === "error" && extraState.message && (
            <p
              role="alert"
              className="bg-danger-bg text-danger-ink rounded-xl px-3 py-2 text-xs font-semibold"
            >
              {extraState.message}
            </p>
          )}
          {extraState.status === "success" && extraState.message && (
            <p
              role="status"
              className="bg-success-bg text-success-ink rounded-xl px-3 py-2 text-xs font-semibold"
            >
              {extraState.message}
            </p>
          )}

          <form action={extraAction} className="space-y-3">
            <input type="hidden" name="dockId" value={dockId} />
            <input type="hidden" name="enabled" value="true" />
            <div>
              <label htmlFor="extra-reason" className="text-ink mb-1 block text-xs font-bold">
                Motivo del servicio extraordinario
              </label>
              <input
                id="extra-reason"
                name="reason"
                type="text"
                required
                {...SHORT_REASON_INPUT_PROPS}
                placeholder="Ej. Extensión por evento local o alta demanda"
                className="border-line-strong text-ink focus:border-brand min-h-10 w-full rounded-xl border bg-white px-3 text-sm outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={isUpdatingExtra}
              className="pressable border-line-strong text-ink hover:bg-surface min-h-10 cursor-pointer rounded-xl border bg-white px-4 text-sm font-bold disabled:opacity-60"
            >
              {isUpdatingExtra ? "Habilitando…" : "Habilitar servicio extraordinario"}
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
