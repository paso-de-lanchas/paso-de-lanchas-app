"use client";

import Link from "next/link";
import { useActionState, useState } from "react";

import type { ActiveVehicleType } from "@/application/vehicles/ports";
import {
  FieldError,
  FormAlert,
  inputClass,
  labelClass,
  SubmitButton,
} from "@/components/form-fields";
import { VehicleIcon } from "@/components/vehicles/vehicle-icon";

import {
  addVehicleAction,
  updateVehicleAction,
  type VehicleFormState,
  type VehicleFormValues,
} from "./actions";

const INITIAL_STATE: VehicleFormState = {};

interface VehicleFormProps {
  mode: "create" | "edit";
  vehicleId?: string;
  vehicleTypes: ActiveVehicleType[];
  initialValues?: VehicleFormValues;
  onCancel?: () => void;
}

export function VehicleForm({
  mode,
  vehicleId,
  vehicleTypes,
  initialValues,
  onCancel,
}: VehicleFormProps) {
  const action =
    mode === "edit" && vehicleId ? updateVehicleAction.bind(null, vehicleId) : addVehicleAction;

  const [state, formAction, isPending] = useActionState(action, INITIAL_STATE);
  const errors = state.fieldErrors ?? {};

  const defaultTypeId =
    initialValues?.vehicleTypeId ?? (vehicleTypes[0] ? String(vehicleTypes[0].id) : "");

  const [selectedTypeId, setSelectedTypeId] = useState(defaultTypeId);
  const [brand, setBrand] = useState(initialValues?.brand ?? "");
  const [model, setModel] = useState(initialValues?.model ?? "");
  const [color, setColor] = useState(initialValues?.color ?? "");
  const [plate, setPlate] = useState(initialValues?.plate ?? "");
  const [photoUrl, setPhotoUrl] = useState(initialValues?.photoUrl ?? "");

  const selectedType =
    vehicleTypes.find((type) => String(type.id) === selectedTypeId) ?? vehicleTypes[0] ?? null;

  const previewTitle = [brand.trim(), model.trim()].filter(Boolean).join(" ") || "Tu vehículo";
  const previewSubtitle = [
    selectedType?.name ?? "Tipo de vehículo",
    color.trim() || "Color neutro",
  ].join(" · ");

  return (
    <form
      action={formAction}
      className="border-line flex flex-col gap-4 rounded-2xl border bg-white p-5 shadow-[0_1px_3px_rgb(15_36_51/0.05)]"
    >
      {/* Vista previa en vivo según tipo y color */}
      <div className="border-line bg-surface/60 flex items-center gap-3.5 rounded-2xl border p-3.5">
        <VehicleIcon
          typeName={selectedType?.name}
          color={color}
          variant="badge"
          size="lg"
          className="bg-white"
        />
        <div className="min-w-0 flex-1">
          <p className="text-ink-muted text-xs font-semibold">Vista previa</p>
          <p className="font-heading text-ink truncate text-base font-bold">{previewTitle}</p>
          <p className="text-ink-muted truncate text-xs">{previewSubtitle}</p>
        </div>
      </div>

      {/* Selector visual de tipo de vehículo */}
      <div className="flex flex-col gap-2">
        <span id="vehicle-type-label" className={labelClass}>
          Tipo de vehículo
        </span>
        <input type="hidden" name="vehicleTypeId" value={selectedTypeId} />
        <div
          role="group"
          aria-labelledby="vehicle-type-label"
          aria-describedby={errors.vehicleTypeId ? "vehicleTypeId-error" : undefined}
          className="grid grid-cols-2 gap-2"
        >
          {vehicleTypes.map((type) => {
            const isSelected = String(type.id) === selectedTypeId;
            return (
              <button
                key={type.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setSelectedTypeId(String(type.id))}
                className={
                  "pressable focus-visible:ring-brand-accent/40 flex min-h-14 cursor-pointer touch-manipulation items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-bold transition-[background-color,border-color,color] duration-150 outline-none focus-visible:ring-4 " +
                  (isSelected
                    ? "border-brand bg-brand border-2 text-white shadow-[0_2px_8px_rgb(11_60_93/0.2)]"
                    : "border-line-strong text-ink hover:border-brand/50 border bg-white")
                }
              >
                <span
                  aria-hidden="true"
                  className={
                    "flex size-9 shrink-0 items-center justify-center rounded-lg p-1 " +
                    (isSelected ? "bg-white/95" : "bg-surface")
                  }
                >
                  <VehicleIcon
                    typeName={type.name}
                    color={color}
                    size="sm"
                    className="h-full w-full"
                  />
                </span>
                <span className="truncate">{type.name}</span>
              </button>
            );
          })}
        </div>
        <FieldError id="vehicleTypeId-error" message={errors.vehicleTypeId} />
      </div>

      {/* Marca, modelo, color y placas */}
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="brand" className={labelClass}>
            Marca
          </label>
          <input
            id="brand"
            name="brand"
            type="text"
            value={brand}
            onChange={(event) => setBrand(event.target.value)}
            placeholder="Ej. Nissan"
            maxLength={40}
            required
            aria-invalid={!!errors.brand}
            aria-describedby={errors.brand ? "brand-error" : undefined}
            className={inputClass}
          />
          <FieldError id="brand-error" message={errors.brand} />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="model" className={labelClass}>
            Modelo
          </label>
          <input
            id="model"
            name="model"
            type="text"
            value={model}
            onChange={(event) => setModel(event.target.value)}
            placeholder="Ej. Versa"
            maxLength={40}
            required
            aria-invalid={!!errors.model}
            aria-describedby={errors.model ? "model-error" : undefined}
            className={inputClass}
          />
          <FieldError id="model-error" message={errors.model} />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="color" className={labelClass}>
            Color
          </label>
          <input
            id="color"
            name="color"
            type="text"
            value={color}
            onChange={(event) => setColor(event.target.value)}
            placeholder="Ej. Blanco"
            maxLength={30}
            required
            aria-invalid={!!errors.color}
            aria-describedby={errors.color ? "color-error" : undefined}
            className={inputClass}
          />
          <FieldError id="color-error" message={errors.color} />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="plate" className={labelClass}>
            Placas
          </label>
          <input
            id="plate"
            name="plate"
            type="text"
            value={plate}
            onChange={(event) => setPlate(event.target.value)}
            placeholder="Ej. YXZ123A"
            maxLength={15}
            required
            aria-invalid={!!errors.plate}
            aria-describedby="plate-help plate-error"
            className={`${inputClass} uppercase`}
          />
          <FieldError id="plate-error" message={errors.plate} />
        </div>
      </div>

      <p id="plate-help" className="text-ink-muted -mt-1 text-xs leading-relaxed">
        No puedes registrar dos vehículos con las mismas placas. Se guardan en mayúsculas y sin
        espacios ni guiones.
      </p>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="photoUrl" className={labelClass}>
          Fotografía (opcional)
        </label>
        <input
          id="photoUrl"
          name="photoUrl"
          type="url"
          value={photoUrl}
          onChange={(event) => setPhotoUrl(event.target.value)}
          placeholder="https://..."
          aria-invalid={!!errors.photoUrl}
          aria-describedby={errors.photoUrl ? "photoUrl-error" : undefined}
          className={inputClass}
        />
        <FieldError id="photoUrl-error" message={errors.photoUrl} />
      </div>

      <FormAlert message={state.error} />

      <div className="flex flex-col gap-2.5 pt-1">
        <SubmitButton
          pending={isPending}
          pendingLabel={mode === "edit" ? "Guardando cambios…" : "Guardando vehículo…"}
        >
          {mode === "edit" ? "Guardar cambios" : "Guardar vehículo"}
        </SubmitButton>

        {mode === "edit" ? (
          <Link
            href="/pasajero/vehiculos"
            className="pressable border-line text-ink hover:border-brand/40 focus-visible:ring-brand-accent/40 flex h-12 w-full cursor-pointer touch-manipulation items-center justify-center rounded-[14px] border bg-white text-base font-bold outline-none focus-visible:ring-4"
          >
            Cancelar
          </Link>
        ) : onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            className="pressable border-line text-ink hover:border-brand/40 focus-visible:ring-brand-accent/40 flex h-12 w-full cursor-pointer touch-manipulation items-center justify-center rounded-[14px] border bg-white text-base font-bold outline-none focus-visible:ring-4"
          >
            Cancelar
          </button>
        ) : null}
      </div>
    </form>
  );
}
