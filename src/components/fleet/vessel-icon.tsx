import type { VesselKind } from "@/domain/fleet/vessel";
import { DEFAULT_VEHICLE_COLOR, vehicleColorFromName } from "@/domain/vehicles/vehicle-appearance";
import { cn } from "@/lib/utils";

export interface VesselIconProps {
  kind: VesselKind;
  color?: string | null;
  size?: "sm" | "md" | "lg";
  variant?: "plain" | "badge";
  className?: string;
}

const PLAIN_SIZES = {
  sm: "h-6 w-9",
  md: "h-8 w-12",
  lg: "h-10 w-16",
} as const;

const BADGE_SIZES = {
  sm: "size-10 rounded-xl p-1.5",
  md: "size-12 rounded-xl p-1.5",
  lg: "size-16 rounded-2xl p-2",
} as const;

function VesselSvg({
  kind,
  fill,
  isLight,
  className,
}: {
  kind: VesselKind;
  fill: string;
  isLight: boolean;
  className?: string;
}) {
  const stroke = "#0F2433";
  const isVeryDark = fill.toUpperCase() === "#1F2933";
  const detailStroke = isVeryDark ? "#64748B" : stroke;
  const cabinFill = isLight ? "#D7E6F0" : "#E6F1F7";

  if (kind === "FERRY") {
    return (
      <svg viewBox="0 0 64 40" fill="none" aria-hidden="true" className={className}>
        {/* Puente / cabina superior del transbordador */}
        <path
          d="M19 10H45C46.7 10 48 11.3 48 13V18H16V13C16 11.3 17.3 10 19 10Z"
          fill={cabinFill}
          stroke={detailStroke}
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <line
          x1="25"
          y1="14"
          x2="39"
          y2="14"
          stroke={detailStroke}
          strokeWidth="2"
          strokeLinecap="round"
        />
        {/* Cubierta vehicular */}
        <path
          d="M9 18H55L58 24H6L9 18Z"
          fill={fill}
          stroke={stroke}
          strokeWidth="2.1"
          strokeLinejoin="round"
        />
        {/* Casco */}
        <path
          d="M6 24H58L53.5 31H10.5L6 24Z"
          fill={fill}
          stroke={stroke}
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        {/* Olas */}
        <path
          d="M6 35C10 33 14 33 18 35C22 37 26 37 30 35C34 33 38 33 42 35C46 37 50 37 54 35L58 34"
          stroke="#0A88B8"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 64 40" fill="none" aria-hidden="true" className={className}>
      {/* Toldo / techo de la lancha */}
      <path
        d="M16 12H42C44 12 45.5 13.4 46 15.2L47.5 21H14.5L16 12Z"
        fill={cabinFill}
        stroke={detailStroke}
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <line x1="25" y1="12" x2="25" y2="21" stroke={detailStroke} strokeWidth="1.7" />
      <line x1="36" y1="12" x2="36" y2="21" stroke={detailStroke} strokeWidth="1.7" />
      {/* Casco de la lancha con color */}
      <path
        d="M8 21H53C55.5 21 57 23.4 55.8 25.5L52 31H13L8 21Z"
        fill={fill}
        stroke={stroke}
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      {/* Olas */}
      <path
        d="M6 35C10 33 14 33 18 35C22 37 26 37 30 35C34 33 38 33 42 35C46 37 50 37 54 35L58 34"
        stroke="#0A88B8"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Ícono SVG de embarcación (lancha o transbordador) relleno con el color de la unidad. */
export function VesselIcon({
  kind,
  color,
  size = "md",
  variant = "plain",
  className,
}: VesselIconProps) {
  const swatch = vehicleColorFromName(color ?? "") ?? DEFAULT_VEHICLE_COLOR;

  if (variant === "badge") {
    return (
      <span
        aria-hidden="true"
        className={cn(
          "border-line/80 bg-surface inline-flex shrink-0 items-center justify-center border",
          BADGE_SIZES[size],
          className,
        )}
      >
        <VesselSvg
          kind={kind}
          fill={swatch.hex}
          isLight={swatch.isLight}
          className="h-full w-full"
        />
      </span>
    );
  }

  return (
    <VesselSvg
      kind={kind}
      fill={swatch.hex}
      isLight={swatch.isLight}
      className={cn("shrink-0", PLAIN_SIZES[size], className)}
    />
  );
}
