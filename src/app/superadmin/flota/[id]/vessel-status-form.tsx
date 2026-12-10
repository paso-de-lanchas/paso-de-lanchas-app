"use client";

import { AlertTriangle } from "lucide-react";
import { useActionState, useState } from "react";

import { getVesselState, type VesselStatus } from "@/domain/fleet/vessel-status";

import { changeVesselStatusAction, type VesselStatusActionState } from "../actions";

const STATUS_LABELS: Record<VesselStatus, string> = {
  ACTIVE: "Activa",
  MAINTENANCE: "En mantenimiento",
  SEIZED: "Embargada por el SAT",
  OUT_OF_SERVICE: "Fuera de servicio",
};

const initialState: VesselStatusActionState = {
  error: null,
  success: null,
};

interface VesselStatusFormProps {
  vesselId: string;
  currentStatus: VesselStatus;
  inTransit?: boolean;
}

export function VesselStatusForm({
  vesselId,
  currentStatus,
  inTransit = false,
}: VesselStatusFormProps) {
  const boundAction = changeVesselStatusAction.bind(null, vesselId);
  const [state, formAction, isPending] = useActionState(boundAction, initialState);
  const availableStatuses = getVesselState(currentStatus).allowedTransitions();
  const [selectedStatus, setSelectedStatus] = useState<VesselStatus | "">(
    availableStatuses[0] ?? "",
  );
  const effectiveStatus =
    selectedStatus && availableStatuses.includes(selectedStatus)
      ? selectedStatus
      : (availableStatuses[0] ?? "");

  const blockedByTransit = inTransit && effectiveStatus !== "ACTIVE";

  return (
    <form
      action={formAction}
      className="border-line space-y-4 rounded-2xl border bg-white p-5 shadow-xs"
    >
      <div>
        <h2 className="font-heading text-ink text-lg font-bold">Cambiar estado</h2>
        <p className="text-ink-muted text-xs">
          Estado actual: <span className="text-ink font-bold">{STATUS_LABELS[currentStatus]}</span>.
          Selecciona el nuevo estado e indica el motivo obligatorio.
        </p>
      </div>

      {inTransit && (
        <div
          role="alert"
          className="bg-warning-bg text-warning-ink flex items-start gap-2 rounded-xl border border-amber-300 p-3 text-xs font-semibold"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>
            Esta embarcación está en tránsito ahora. No puede pasar a mantenimiento ni salir de
            servicio hasta terminar su viaje.
          </p>
        </div>
      )}

      {state.error ? (
        <div
          role="alert"
          className="bg-danger-bg text-danger-ink rounded-xl border border-red-300 px-4 py-3 text-sm font-semibold"
        >
          {state.error}
        </div>
      ) : null}

      {state.success ? (
        <div
          role="status"
          className="bg-success-bg text-success-ink rounded-xl border border-emerald-300 px-4 py-3 text-sm font-semibold"
        >
          {state.success}
        </div>
      ) : null}

      <div>
        <span className="text-ink mb-1.5 block text-sm font-bold">Nuevo estado</span>
        <input type="hidden" name="toStatus" value={effectiveStatus} />
        <div role="group" aria-label="Nuevo estado" className="grid grid-cols-2 gap-2">
          {availableStatuses.map((status) => {
            const active = effectiveStatus === status;
            return (
              <button
                key={status}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedStatus(status)}
                className={`pressable min-h-11 cursor-pointer rounded-xl border px-3 text-xs font-bold transition-colors ${
                  active
                    ? "border-brand bg-brand text-white"
                    : "border-line-strong text-ink hover:bg-surface bg-white"
                }`}
              >
                {STATUS_LABELS[status]}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <label htmlFor="status-reason" className="text-ink mb-1.5 block text-sm font-bold">
          Motivo del cambio (obligatorio)
        </label>
        <textarea
          id="status-reason"
          name="reason"
          rows={2}
          required
          minLength={3}
          maxLength={500}
          placeholder="Ej. Revisión preventiva de motor o liberación de trámite"
          className="border-line-strong text-ink focus:border-brand focus:ring-brand/20 w-full rounded-xl border bg-white px-3 py-2 text-sm outline-none focus:ring-3"
        />
      </div>

      <button
        type="submit"
        disabled={isPending || availableStatuses.length === 0 || blockedByTransit}
        className="pressable bg-brand hover:bg-brand-hover min-h-11 w-full cursor-pointer rounded-xl px-4 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isPending ? "Guardando estado…" : "Guardar estado"}
      </button>
    </form>
  );
}
