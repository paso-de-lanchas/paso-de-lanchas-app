"use client";

import { ChevronDown } from "lucide-react";

import {
  COLOR_OPTIONS,
  DEFAULT_VEHICLE_COLOR,
  vehicleColorFromName,
} from "@/domain/vehicles/vehicle-appearance";

interface ColorSelectProps {
  id: string;
  name: string;
  value: string;
  onChange: (next: string) => void;
  required?: boolean;
  /** Texto de la opción vacía ("Elige un color" o "Sin color" si es opcional). */
  emptyLabel?: string;
  invalid?: boolean;
  describedBy?: string;
  /** `lg` para los formularios del pasajero (52 px), `md` para los del personal. */
  size?: "md" | "lg";
}

/**
 * Lista desplegable de colores válidos (los mismos que acepta el servidor) con una muestra del
 * tono elegido. Sustituye al campo de texto libre para no recibir colores mal escritos.
 */
export function ColorSelect({
  id,
  name,
  value,
  onChange,
  required = false,
  emptyLabel = "Elige un color",
  invalid = false,
  describedBy,
  size = "md",
}: ColorSelectProps) {
  const sizeClass = size === "lg" ? "h-[52px] text-base" : "min-h-11 text-sm";
  const swatch = vehicleColorFromName(value) ?? DEFAULT_VEHICLE_COLOR;

  return (
    <div className="relative flex items-center">
      <span
        aria-hidden="true"
        className="border-line-strong pointer-events-none absolute left-3 size-4 rounded-full border"
        style={{ backgroundColor: value ? swatch.hex : "transparent" }}
      />
      <select
        id={id}
        name={name}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        required={required}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        className={`border-line-strong text-ink focus:border-brand focus:ring-brand/20 aria-[invalid=true]:border-danger-ink w-full cursor-pointer appearance-none rounded-xl border bg-white pr-9 pl-9 outline-none focus:ring-3 ${sizeClass}`}
      >
        <option value="">{emptyLabel}</option>
        {COLOR_OPTIONS.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="text-ink-muted pointer-events-none absolute right-3 size-4"
      />
    </div>
  );
}
