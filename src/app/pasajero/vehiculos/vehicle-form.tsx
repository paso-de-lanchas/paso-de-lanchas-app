"use client";

import Link from "next/link";
import { useActionState, useRef, useState } from "react";

import { ImageFileInput } from "@/components/forms/image-file-input";
import type { ActiveVehicleType } from "@/application/vehicles/ports";
import {
  FieldError,
  FormAlert,
  inputClass,
  labelClass,
  SubmitButton,
} from "@/components/form-fields";
import { CatalogCombobox } from "@/components/forms/catalog-combobox";
import { ColorSelect } from "@/components/forms/color-select";
import { useFormValidation } from "@/components/forms/use-form-validity";
import { VehicleIcon } from "@/components/vehicles/vehicle-icon";
import {
  PLATE_INPUT_PROPS,
  VEHICLE_BRAND_INPUT_PROPS,
  VEHICLE_MODEL_INPUT_PROPS,
} from "@/domain/shared/input-limits";
import {
  canonicalColorOption,
  vehicleKindFromTypeName,
} from "@/domain/vehicles/vehicle-appearance";
import { bodyStyleFor, listBrands, listModels } from "@/domain/vehicles/vehicle-catalog";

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
  const [color, setColor] = useState<string>(canonicalColorOption(initialValues?.color));
  const [plate, setPlate] = useState(initialValues?.plate ?? "");
  const [photoLoadFailed, setPhotoLoadFailed] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  const selectedType =
    vehicleTypes.find((type) => String(type.id) === selectedTypeId) ?? vehicleTypes[0] ?? null;
  const requiresPlate = selectedType?.requiresPlate ?? true;
  const { isValid, issues } = useFormValidation(
    formRef,
    `${selectedTypeId}|${requiresPlate}|${brand}|${model}|${color}|${plate}`,
  );
  const selectedKind = vehicleKindFromTypeName(selectedType?.name ?? "");
  const brandOptions = listBrands(selectedKind);
  const modelOptions = listModels(selectedKind, brand);
  const previewBodyStyle = bodyStyleFor({ kind: selectedKind, brand, model });

  const brandPlaceholder =
    selectedKind === "MOTORCYCLE"
      ? "Ej. Italika"
      : selectedKind === "BICYCLE"
        ? "Ej. Genérica"
        : "Ej. Nissan";
  const modelPlaceholder =
    selectedKind === "MOTORCYCLE"
      ? "Ej. FT150"
      : selectedKind === "BICYCLE"
        ? "Ej. Urbana"
        : "Ej. Versa";

  const previewTitle = [brand.trim(), model.trim()].filter(Boolean).join(" ") || "Tu vehículo";
  const previewSubtitle = [
    selectedType?.name ?? "Tipo de vehículo",
    color.trim() || "Color neutro",
  ].join(" · ");

  return (
    <form
      ref={formRef}
      action={formAction}
      className="border-line flex flex-col gap-4 rounded-2xl border bg-white p-5 shadow-[0_1px_3px_rgb(15_36_51/0.05)]"
    >
      {/* Vista previa en vivo según tipo, carrocería y color */}
      <div className="border-line bg-surface/60 flex items-center gap-3.5 rounded-2xl border p-3.5">
        <VehicleIcon
          typeName={selectedType?.name}
          color={color}
          bodyStyle={previewBodyStyle}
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
          <CatalogCombobox
            id="brand"
            name="brand"
            value={brand}
            onChange={setBrand}
            options={brandOptions}
            otherLabel="Otra marca"
            placeholder={brandPlaceholder}
            {...VEHICLE_BRAND_INPUT_PROPS}
            required
            invalid={!!errors.brand}
            describedBy={errors.brand ? "brand-error" : undefined}
          />
          <FieldError id="brand-error" message={errors.brand} />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="model" className={labelClass}>
            Modelo
          </label>
          <CatalogCombobox
            id="model"
            name="model"
            value={model}
            onChange={setModel}
            options={modelOptions}
            otherLabel="Otro modelo"
            placeholder={modelPlaceholder}
            {...VEHICLE_MODEL_INPUT_PROPS}
            required
            invalid={!!errors.model}
            describedBy={errors.model ? "model-error" : undefined}
          />
          <FieldError id="model-error" message={errors.model} />
        </div>

        <div className={`flex flex-col gap-1.5 ${requiresPlate ? "" : "col-span-2"}`}>
          <label htmlFor="color" className={labelClass}>
            Color
          </label>
          <ColorSelect
            id="color"
            name="color"
            value={color}
            onChange={setColor}
            required
            size="lg"
            invalid={!!errors.color}
            describedBy={errors.color ? "color-error" : undefined}
          />
          <FieldError id="color-error" message={errors.color} />
        </div>

        {requiresPlate && (
          <div className="flex flex-col gap-1.5">
            <label htmlFor="plate" className={labelClass}>
              Placas
            </label>
            <input
              id="plate"
              name="plate"
              {...PLATE_INPUT_PROPS}
              value={plate}
              onChange={(event) => setPlate(event.target.value)}
              placeholder="Ej. YXZ123A"
              title="Solo letras, números y guiones (entre 3 y 10 caracteres)."
              required
              aria-invalid={!!errors.plate}
              aria-describedby="plate-help plate-error"
              className={`${inputClass} uppercase`}
            />
            <FieldError id="plate-error" message={errors.plate} />
          </div>
        )}
      </div>

      {requiresPlate && (
        <p id="plate-help" className="text-ink-muted -mt-1 text-xs leading-relaxed">
          No puedes registrar dos vehículos con las mismas placas. Se guardan en mayúsculas y sin
          espacios ni guiones.
        </p>
      )}

      <div className="flex flex-col gap-2">
        <label htmlFor="photo" className={labelClass}>
          Fotografía del vehículo (opcional)
        </label>
        {mode === "edit" && vehicleId && initialValues?.hasPhoto && (
          <div className="border-line bg-surface/60 flex items-center gap-3 rounded-xl border p-2.5">
            {!photoLoadFailed ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={`/api/vehiculos/${vehicleId}/foto`}
                alt={`Fotografía de ${previewTitle}`}
                onError={() => setPhotoLoadFailed(true)}
                className="size-16 shrink-0 rounded-lg object-cover"
              />
            ) : (
              <span className="border-line text-ink-muted flex size-16 shrink-0 items-center justify-center rounded-lg border bg-white text-center text-[11px] font-semibold">
                Sin imagen
              </span>
            )}
            <label className="text-ink flex cursor-pointer items-center gap-2 text-xs font-semibold">
              <input type="checkbox" name="removePhoto" className="size-4 accent-[#0b3c5d]" />
              Quitar fotografía actual
            </label>
          </div>
        )}
        <ImageFileInput
          id="photo"
          name="photo"
          aria-describedby="photo-help"
          className="border-line-strong text-ink file:bg-brand/10 file:text-brand hover:file:bg-brand/20 block w-full cursor-pointer rounded-xl border bg-white px-3 py-2 text-sm file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:px-3 file:py-1.5 file:text-xs file:font-bold"
        />
        <p id="photo-help" className="text-ink-muted text-xs">
          Sube una foto desde tu cámara o galería (JPEG, PNG o WebP, hasta 5 MB; las fotos grandes
          se reducen solas).
        </p>
      </div>

      <FormAlert message={state.error} />

      <div className="flex flex-col gap-2.5 pt-1">
        <SubmitButton
          pending={isPending}
          pendingLabel={mode === "edit" ? "Guardando cambios…" : "Guardando vehículo…"}
          disabled={!isValid}
          issues={issues}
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
