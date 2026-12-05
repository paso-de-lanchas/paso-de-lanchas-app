"use client";

import Link from "next/link";
import { useActionState, useState } from "react";

import type {
  VehicleTypeOption,
  VesselVehicleCapacityDetail,
} from "@/application/fleet/vessel-ports";
import { VesselIcon } from "@/components/fleet/vessel-icon";
import { VehicleIcon } from "@/components/vehicles/vehicle-icon";
import type { VesselKind } from "@/domain/fleet/vessel";
import { DEFAULT_VEHICLE_COLOR, vehicleColorFromName } from "@/domain/vehicles/vehicle-appearance";

import type { VesselActionState } from "./actions";

export interface VesselFormInitial {
  id: string;
  code: string;
  name: string;
  kind: VesselKind;
  registration: string;
  color: string | null;
  photoUrl: string | null;
  passengerCapacity: number;
  vehicleCapacities: VesselVehicleCapacityDetail[];
}

interface VesselFormProps {
  mode: "create" | "edit";
  vehicleTypes: VehicleTypeOption[];
  initialVessel?: VesselFormInitial;
  action: (prevState: VesselActionState, formData: FormData) => Promise<VesselActionState>;
}

const INITIAL_STATE: VesselActionState = { error: null };

export function VesselForm({ mode, vehicleTypes, initialVessel, action }: VesselFormProps) {
  const [state, formAction, isPending] = useActionState(action, INITIAL_STATE);
  const [kind, setKind] = useState<VesselKind>(initialVessel?.kind ?? "BOAT");
  const [colorText, setColorText] = useState(initialVessel?.color ?? "");

  const capacityMap = new Map<number, number>(
    (initialVessel?.vehicleCapacities ?? []).map((vc) => [vc.vehicleTypeId, vc.capacity]),
  );
  const swatch = vehicleColorFromName(colorText) ?? DEFAULT_VEHICLE_COLOR;

  return (
    <form
      action={formAction}
      className="border-line space-y-6 rounded-2xl border bg-white p-6 shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-ink text-lg font-bold">
            {mode === "create" ? "Datos de la nueva embarcación" : "Datos de la embarcación"}
          </h2>
          <p className="text-ink-muted text-xs">
            Lanchas tienen 40 pasajeros; transbordadores admiten capacidad por tipo de vehículo.
          </p>
        </div>
        <div className="border-line bg-surface/60 flex items-center gap-2.5 rounded-xl border px-3 py-2">
          <VesselIcon kind={kind} color={colorText} size="sm" variant="badge" />
          <div className="text-xs">
            <p className="text-ink font-bold">{kind === "FERRY" ? "Transbordador" : "Lancha"}</p>
            <p className="text-ink-muted flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="border-line-strong inline-block size-2.5 rounded-full border"
                style={{ backgroundColor: swatch.hex }}
              />
              {colorText.trim() || "Color predeterminado"}
            </p>
          </div>
        </div>
      </div>

      {state.error ? (
        <div
          role="alert"
          className="bg-danger-bg text-danger-ink rounded-xl border border-red-300 px-4 py-3 text-sm font-semibold"
        >
          {state.error}
        </div>
      ) : null}

      {/* Selector visual de tipo de embarcación */}
      <div>
        <span className="text-ink mb-1.5 block text-sm font-bold">Tipo de embarcación *</span>
        <input type="hidden" name="kind" value={kind} />
        <div role="group" aria-label="Tipo de embarcación" className="grid grid-cols-2 gap-3">
          {(
            [
              { value: "BOAT" as const, label: "Lancha", desc: "Solo pasajeros (40 lugares)" },
              {
                value: "FERRY" as const,
                label: "Transbordador",
                desc: "Pasajeros y vehículos",
              },
            ] as const
          ).map((option) => {
            const active = kind === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => setKind(option.value)}
                className={`pressable flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-left transition-colors ${
                  active
                    ? "border-brand bg-brand/5 ring-brand ring-1"
                    : "border-line-strong hover:bg-surface bg-white"
                }`}
              >
                <VesselIcon kind={option.value} color={colorText} size="sm" variant="badge" />
                <div>
                  <span className="text-ink block text-sm font-bold">{option.label}</span>
                  <span className="text-ink-muted block text-xs">{option.desc}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="code" className="text-ink mb-1.5 block text-sm font-bold">
            Código *
          </label>
          <input
            id="code"
            name="code"
            type="text"
            required
            maxLength={10}
            defaultValue={initialVessel?.code ?? ""}
            placeholder="Ej. L-09 o T-02"
            className="border-line-strong text-ink focus:border-brand focus:ring-brand/20 min-h-11 w-full rounded-xl border bg-white px-3.5 text-sm outline-none focus:ring-3"
          />
        </div>

        <div>
          <label htmlFor="registration" className="text-ink mb-1.5 block text-sm font-bold">
            Matrícula *
          </label>
          <input
            id="registration"
            name="registration"
            type="text"
            required
            maxLength={30}
            defaultValue={initialVessel?.registration ?? ""}
            placeholder="Ej. VER-1234-A"
            className="border-line-strong text-ink focus:border-brand focus:ring-brand/20 min-h-11 w-full rounded-xl border bg-white px-3.5 text-sm outline-none focus:ring-3"
          />
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="name" className="text-ink mb-1.5 block text-sm font-bold">
            Nombre de la embarcación *
          </label>
          <input
            id="name"
            name="name"
            type="text"
            required
            maxLength={60}
            defaultValue={initialVessel?.name ?? ""}
            placeholder="Ej. Lancha 09 «Coatzacoalcos»"
            className="border-line-strong text-ink focus:border-brand focus:ring-brand/20 min-h-11 w-full rounded-xl border bg-white px-3.5 text-sm outline-none focus:ring-3"
          />
        </div>

        <div>
          <label htmlFor="passengerCapacity" className="text-ink mb-1.5 block text-sm font-bold">
            Capacidad de pasajeros *
          </label>
          <input
            id="passengerCapacity"
            name="passengerCapacity"
            type="number"
            required
            min={1}
            step={1}
            defaultValue={initialVessel?.passengerCapacity ?? 40}
            placeholder="Ej. 40"
            className="border-line-strong text-ink focus:border-brand focus:ring-brand/20 min-h-11 w-full rounded-xl border bg-white px-3.5 text-sm tabular-nums outline-none focus:ring-3"
          />
        </div>

        <div>
          <label htmlFor="color" className="text-ink mb-1.5 block text-sm font-bold">
            Color
          </label>
          <div className="relative flex items-center">
            <span
              aria-hidden="true"
              className="border-line-strong pointer-events-none absolute left-3 size-4 rounded-full border"
              style={{ backgroundColor: swatch.hex }}
            />
            <input
              id="color"
              name="color"
              type="text"
              maxLength={30}
              value={colorText}
              onChange={(e) => setColorText(e.target.value)}
              placeholder="Ej. Azul marino, Rojo, Blanco"
              className="border-line-strong text-ink focus:border-brand focus:ring-brand/20 min-h-11 w-full rounded-xl border bg-white pr-3.5 pl-9 text-sm outline-none focus:ring-3"
            />
          </div>
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="photoUrl" className="text-ink mb-1.5 block text-sm font-bold">
            URL de fotografía (opcional, https://)
          </label>
          <input
            id="photoUrl"
            name="photoUrl"
            type="url"
            defaultValue={initialVessel?.photoUrl ?? ""}
            placeholder="https://..."
            className="border-line-strong text-ink focus:border-brand focus:ring-brand/20 min-h-11 w-full rounded-xl border bg-white px-3.5 text-sm outline-none focus:ring-3"
          />
        </div>
      </div>

      {kind === "FERRY" ? (
        <fieldset className="border-line bg-surface/60 space-y-4 rounded-2xl border p-4">
          <legend className="text-ink px-2 text-sm font-bold">
            Capacidad por tipo de vehículo (Transbordador)
          </legend>

          {vehicleTypes.length === 0 ? (
            <p className="text-ink-muted text-sm">
              No hay tipos de vehículo activos registrados en la base de datos.
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {vehicleTypes.map((vt) => (
                <div
                  key={vt.id}
                  className="border-line flex items-center justify-between gap-3 rounded-xl border bg-white p-3"
                >
                  <div className="flex items-center gap-2.5">
                    <VehicleIcon typeName={vt.name} size="sm" variant="badge" />
                    <label
                      htmlFor={`vehicleCapacity_${vt.id}`}
                      className="text-ink text-sm font-bold"
                    >
                      {vt.name}
                    </label>
                  </div>
                  <input
                    id={`vehicleCapacity_${vt.id}`}
                    name={`vehicleCapacity_${vt.id}`}
                    type="number"
                    min={0}
                    step={1}
                    defaultValue={capacityMap.get(vt.id) ?? 0}
                    className="border-line-strong text-ink focus:border-brand min-h-10 w-20 rounded-lg border bg-white px-2.5 text-right text-sm font-bold tabular-nums outline-none"
                  />
                </div>
              ))}
            </div>
          )}
        </fieldset>
      ) : null}

      <div className="border-line flex items-center justify-end gap-3 border-t pt-4">
        <Link
          href="/superadmin/flota"
          className="border-line-strong text-ink hover:bg-surface inline-flex min-h-11 items-center rounded-xl border bg-white px-4 text-sm font-semibold"
        >
          Cancelar
        </Link>
        <button
          type="submit"
          disabled={isPending}
          className="pressable bg-brand hover:bg-brand-hover min-h-11 cursor-pointer rounded-xl px-5 text-sm font-bold text-white disabled:opacity-60"
        >
          {isPending
            ? "Guardando…"
            : mode === "create"
              ? "Registrar embarcación"
              : "Guardar cambios"}
        </button>
      </div>
    </form>
  );
}
