"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";

import type {
  VehicleTypeOption,
  VesselVehicleCapacityDetail,
} from "@/application/fleet/vessel-ports";
import { VesselIcon } from "@/components/fleet/vessel-icon";
import { VehicleIcon } from "@/components/vehicles/vehicle-icon";
import { resolveDisplayPhotoSrc } from "@/domain/files/image-validation";
import {
  buildDefaultVehicleCapacities,
  DEFAULT_PASSENGER_CAPACITY,
} from "@/domain/fleet/default-capacities";
import type { VesselKind } from "@/domain/fleet/vessel";
import {
  VESSEL_CODE_INPUT_PROPS,
  VESSEL_COLOR_INPUT_PROPS,
  VESSEL_NAME_INPUT_PROPS,
  VESSEL_PASSENGER_CAPACITY_INPUT_PROPS,
  VESSEL_REGISTRATION_INPUT_PROPS,
  VESSEL_VEHICLE_CAPACITY_INPUT_PROPS,
} from "@/domain/shared/input-limits";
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
  const initialKind: VesselKind = initialVessel?.kind ?? "BOAT";
  const [kind, setKind] = useState<VesselKind>(initialKind);
  const [colorText, setColorText] = useState(initialVessel?.color ?? "");
  const [passengerCapacity, setPassengerCapacity] = useState<string>(() =>
    String(initialVessel?.passengerCapacity ?? DEFAULT_PASSENGER_CAPACITY[initialKind]),
  );
  const [vehicleCapacities, setVehicleCapacities] = useState<Record<number, string>>(() => {
    if (mode === "edit" && initialVessel) {
      const savedMap = new Map(
        initialVessel.vehicleCapacities.map((vc) => [vc.vehicleTypeId, vc.capacity]),
      );
      const record: Record<number, string> = {};
      for (const vt of vehicleTypes) {
        record[vt.id] = String(savedMap.get(vt.id) ?? 0);
      }
      return record;
    }
    const defaults = buildDefaultVehicleCapacities(initialKind, vehicleTypes);
    return Object.fromEntries(Object.entries(defaults).map(([k, v]) => [Number(k), String(v)]));
  });

  const existingPhotoSrc =
    mode === "edit" && initialVessel
      ? resolveDisplayPhotoSrc(
          initialVessel.photoUrl,
          `/api/superadmin/flota/${initialVessel.id}/foto`,
        )
      : null;

  const [selectedPreviewUrl, setSelectedPreviewUrl] = useState<string | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [photoLoadFailed, setPhotoLoadFailed] = useState(false);

  useEffect(() => {
    return () => {
      if (selectedPreviewUrl) {
        URL.revokeObjectURL(selectedPreviewUrl);
      }
    };
  }, [selectedPreviewUrl]);

  function handleKindChange(nextKind: VesselKind) {
    if (nextKind === kind) return;
    setKind(nextKind);
    if (mode === "create") {
      setPassengerCapacity(String(DEFAULT_PASSENGER_CAPACITY[nextKind]));
    }
    const defaults = buildDefaultVehicleCapacities(nextKind, vehicleTypes);
    setVehicleCapacities(
      Object.fromEntries(Object.entries(defaults).map(([k, v]) => [Number(k), String(v)])),
    );
  }

  function handlePhotoFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (selectedPreviewUrl) {
      URL.revokeObjectURL(selectedPreviewUrl);
    }
    if (file) {
      setSelectedPreviewUrl(URL.createObjectURL(file));
      setRemovePhoto(false);
      setPhotoLoadFailed(false);
    } else {
      setSelectedPreviewUrl(null);
    }
  }

  const activePhotoSrc = selectedPreviewUrl ?? (!removePhoto ? existingPhotoSrc : null);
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
                onClick={() => handleKindChange(option.value)}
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
            {...VESSEL_CODE_INPUT_PROPS}
            required
            defaultValue={initialVessel?.code ?? ""}
            placeholder="Ej. L-09 o T-02"
            className="border-line-strong text-ink focus:border-brand focus:ring-brand/20 min-h-11 w-full rounded-xl border bg-white px-3.5 text-sm uppercase outline-none focus:ring-3"
          />
        </div>

        <div>
          <label htmlFor="registration" className="text-ink mb-1.5 block text-sm font-bold">
            Matrícula *
          </label>
          <input
            id="registration"
            name="registration"
            {...VESSEL_REGISTRATION_INPUT_PROPS}
            required
            defaultValue={initialVessel?.registration ?? ""}
            placeholder="Ej. VER-1234-A"
            className="border-line-strong text-ink focus:border-brand focus:ring-brand/20 min-h-11 w-full rounded-xl border bg-white px-3.5 text-sm uppercase outline-none focus:ring-3"
          />
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="name" className="text-ink mb-1.5 block text-sm font-bold">
            Nombre de la embarcación *
          </label>
          <input
            id="name"
            name="name"
            {...VESSEL_NAME_INPUT_PROPS}
            required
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
            {...VESSEL_PASSENGER_CAPACITY_INPUT_PROPS}
            required
            value={passengerCapacity}
            onChange={(e) => setPassengerCapacity(e.target.value)}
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
              {...VESSEL_COLOR_INPUT_PROPS}
              value={colorText}
              onChange={(e) => setColorText(e.target.value)}
              placeholder="Ej. Azul marino, Rojo, Blanco"
              className="border-line-strong text-ink focus:border-brand focus:ring-brand/20 min-h-11 w-full rounded-xl border bg-white pr-3.5 pl-9 text-sm outline-none focus:ring-3"
            />
          </div>
        </div>

        <div className="space-y-2 sm:col-span-2">
          <label htmlFor="vessel-photo" className="text-ink block text-sm font-bold">
            Fotografía de la embarcación (opcional)
          </label>

          {activePhotoSrc && !photoLoadFailed ? (
            <div className="border-line bg-surface/60 flex flex-wrap items-center gap-3 rounded-xl border p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={activePhotoSrc}
                alt={`Vista previa de ${initialVessel?.name ?? "embarcación"}`}
                onError={() => setPhotoLoadFailed(true)}
                className="border-line size-16 shrink-0 rounded-lg border object-cover"
              />
              <div className="min-w-0 flex-1">
                <p className="text-ink text-xs font-bold">
                  {selectedPreviewUrl ? "Nueva fotografía seleccionada" : "Fotografía actual"}
                </p>
                <p className="text-ink-muted text-[11px]">
                  Al guardar se almacenará de forma privada.
                </p>
              </div>
              {mode === "edit" && existingPhotoSrc && !selectedPreviewUrl ? (
                <button
                  type="button"
                  onClick={() => setRemovePhoto(true)}
                  className="border-line-strong text-danger-ink hover:bg-danger-bg min-h-9 cursor-pointer rounded-lg border bg-white px-3 text-xs font-bold"
                >
                  Quitar foto
                </button>
              ) : null}
            </div>
          ) : null}

          {removePhoto && (
            <>
              <input type="hidden" name="removePhoto" value="on" />
              <div className="border-line bg-surface flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs">
                <span className="text-ink-muted font-semibold">
                  Se quitará la fotografía actual al guardar.
                </span>
                <button
                  type="button"
                  onClick={() => setRemovePhoto(false)}
                  className="text-brand cursor-pointer font-bold underline"
                >
                  Deshacer
                </button>
              </div>
            </>
          )}

          <input
            id="vessel-photo"
            name="photo"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handlePhotoFileChange}
            aria-describedby="vessel-photo-help"
            className="border-line-strong text-ink file:bg-brand/10 file:text-brand hover:file:bg-brand/20 block w-full cursor-pointer rounded-xl border bg-white px-3 py-2 text-sm file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:px-3 file:py-1.5 file:text-xs file:font-bold"
          />
          <p id="vessel-photo-help" className="text-ink-muted text-xs">
            JPEG, PNG o WebP (máximo 5 MB). Se valida el archivo y se guarda de forma privada.
          </p>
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
                    {...VESSEL_VEHICLE_CAPACITY_INPUT_PROPS}
                    value={vehicleCapacities[vt.id] ?? "0"}
                    onChange={(e) =>
                      setVehicleCapacities((prev) => ({ ...prev, [vt.id]: e.target.value }))
                    }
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
