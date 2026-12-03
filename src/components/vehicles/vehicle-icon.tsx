import {
  DEFAULT_VEHICLE_COLOR,
  vehicleColorFromName,
  vehicleKindFromTypeName,
  type VehicleKind,
} from "@/domain/vehicles/vehicle-appearance";
import { cn } from "@/lib/utils";

export interface VehicleIconProps {
  /** Nombre del tipo de vehículo (p. ej. "Automóvil", "Motocicleta"). */
  typeName?: string | null;
  /** Color en texto libre capturado por el pasajero (p. ej. "Rojo vino", "Blanco"). */
  color?: string | null;
  size?: "sm" | "md" | "lg";
  /** "badge" envuelve el SVG en un cuadro redondeado suave ideal para listas y tarjetas. */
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

function VehicleSvg({
  kind,
  fill,
  isLight,
  className,
}: {
  kind: VehicleKind;
  fill: string;
  isLight: boolean;
  className?: string;
}) {
  const stroke = "#0F2433";
  const isVeryDark = fill.toUpperCase() === "#1F2933";
  const detailStroke = isVeryDark ? "#64748B" : stroke;
  const windowFill = isLight ? "#D7E6F0" : "#E6F1F7";
  const tireFill = "#1A2B38";
  const rimFill = "#E4EBF0";

  switch (kind) {
    case "PICKUP":
      return (
        <svg viewBox="0 0 64 40" fill="none" aria-hidden="true" className={className}>
          {/* Carrocería camioneta / pickup de perfil */}
          <path
            d="M6 27V19.5C6 18.4 6.9 17.5 8 17.5H27V11.5C27 10.1 28.1 9 29.5 9H41.5C43 9 44.3 9.9 45 11.2L48.5 17.5H55C56.7 17.5 58 18.8 58 20.5V27C58 28.1 57.1 29 56 29H8C6.9 29 6 28.1 6 27Z"
            fill={fill}
            stroke={stroke}
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          {/* Cabina / ventana */}
          <path
            d="M31 12.2H40.5C41.4 12.2 42.2 12.7 42.6 13.5L45.1 18H31V12.2Z"
            fill={windowFill}
            stroke={detailStroke}
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          {/* Línea de batea */}
          <line
            x1="27"
            y1="18"
            x2="27"
            y2="27"
            stroke={detailStroke}
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          {/* Faro delantero */}
          <rect x="54.2" y="20.5" width="3.2" height="3.2" rx="1" fill="#F5AD0A" />
          {/* Ruedas */}
          <circle cx="17.5" cy="29.5" r="6" fill={tireFill} stroke={stroke} strokeWidth="1.8" />
          <circle cx="17.5" cy="29.5" r="2.4" fill={rimFill} />
          <circle cx="47.5" cy="29.5" r="6" fill={tireFill} stroke={stroke} strokeWidth="1.8" />
          <circle cx="47.5" cy="29.5" r="2.4" fill={rimFill} />
        </svg>
      );

    case "MOTORCYCLE":
      return (
        <svg viewBox="0 0 64 40" fill="none" aria-hidden="true" className={className}>
          {/* Ruedas */}
          <circle cx="15.5" cy="28.5" r="6.8" fill={tireFill} stroke={stroke} strokeWidth="1.8" />
          <circle cx="15.5" cy="28.5" r="3.1" fill={rimFill} />
          <circle cx="48.5" cy="28.5" r="6.8" fill={tireFill} stroke={stroke} strokeWidth="1.8" />
          <circle cx="48.5" cy="28.5" r="3.1" fill={rimFill} />
          {/* Escape y motor */}
          <path
            d="M16 28.5H30L34 22.5H24L20 26"
            stroke={detailStroke}
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Horquilla y manubrio */}
          <path
            d="M48.5 28.5L41.5 11.5H36.5"
            stroke={stroke}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Tanque y carrocería con el color del vehículo */}
          <path
            d="M11 21C14 19.5 18.5 19.5 22 21L29 21.5L34.5 15.5C36.8 14 40.2 14.2 42.2 16L45 19.5L36.5 24.5H23.5L13 24.5C11.4 24.5 10.2 22.5 11 21Z"
            fill={fill}
            stroke={stroke}
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          {/* Asiento */}
          <path d="M17.5 19.8H28.5" stroke={stroke} strokeWidth="3.2" strokeLinecap="round" />
          {/* Faro */}
          <circle cx="44.8" cy="14.5" r="2.2" fill="#F5AD0A" stroke={stroke} strokeWidth="1.4" />
        </svg>
      );

    case "BICYCLE":
      return (
        <svg viewBox="0 0 64 40" fill="none" aria-hidden="true" className={className}>
          {/* Ruedas */}
          <circle cx="15.5" cy="28" r="7.5" stroke={stroke} strokeWidth="2.6" />
          <circle cx="15.5" cy="28" r="1.8" fill={stroke} />
          <circle cx="48.5" cy="28" r="7.5" stroke={stroke} strokeWidth="2.6" />
          <circle cx="48.5" cy="28" r="1.8" fill={stroke} />
          {/* Halo oscuro del cuadro para bicicletas blancas o claras */}
          {isLight && (
            <path
              d="M15.5 28L27 16H41.5L31 28H15.5ZM31 28L25 13M48.5 28L41.5 16L43.5 11.5"
              stroke={stroke}
              strokeWidth="4.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          {/* Cuadro con el color del vehículo */}
          <path
            d="M15.5 28L27 16H41.5L31 28H15.5ZM31 28L25 13M48.5 28L41.5 16L43.5 11.5"
            stroke={fill}
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Asiento y manubrio */}
          <path
            d="M21.5 12.5H28.5M40.5 11.5H47"
            stroke={stroke}
            strokeWidth="2.6"
            strokeLinecap="round"
          />
          {/* Eje de pedales */}
          <circle cx="31" cy="28" r="2.4" fill={rimFill} stroke={stroke} strokeWidth="1.6" />
        </svg>
      );

    case "CAR":
    default:
      return (
        <svg viewBox="0 0 64 40" fill="none" aria-hidden="true" className={className}>
          {/* Carrocería automóvil de perfil */}
          <path
            d="M7 27V21.5C7 19.6 8.4 18 10.3 17.8L16.5 17L22.5 10.8C23.6 9.6 25.1 9 26.8 9H38.5C40.2 9 41.8 9.7 42.9 11L48 17.2L54.2 18.2C56.4 18.6 58 20.4 58 22.7V27C58 28.1 57.1 29 56 29H9C7.9 29 7 28.1 7 27Z"
            fill={fill}
            stroke={stroke}
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          {/* Ventanas */}
          <path
            d="M20.5 17.2L24.8 12.5C25.3 12 26 11.8 26.7 11.8H37.8C38.6 11.8 39.3 12.1 39.8 12.7L43.8 17.2H20.5Z"
            fill={windowFill}
            stroke={detailStroke}
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <line x1="32.5" y1="11.8" x2="32.5" y2="17.2" stroke={detailStroke} strokeWidth="1.6" />
          {/* Faro delantero */}
          <rect x="54.2" y="21" width="3.2" height="3" rx="1" fill="#F5AD0A" />
          {/* Ruedas */}
          <circle cx="18" cy="29.5" r="5.6" fill={tireFill} stroke={stroke} strokeWidth="1.8" />
          <circle cx="18" cy="29.5" r="2.2" fill={rimFill} />
          <circle cx="47" cy="29.5" r="5.6" fill={tireFill} stroke={stroke} strokeWidth="1.8" />
          <circle cx="47" cy="29.5" r="2.2" fill={rimFill} />
        </svg>
      );
  }
}

/**
 * Ícono ilustrado de vehículo de perfil, relleno con el color del vehículo y contorno con contraste.
 * Decorativo (`aria-hidden="true"`): el texto contiguo ya indica tipo y color.
 */
export function VehicleIcon({
  typeName,
  color,
  size = "md",
  variant = "plain",
  className,
}: VehicleIconProps) {
  const kind = vehicleKindFromTypeName(typeName ?? "");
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
        <VehicleSvg
          kind={kind}
          fill={swatch.hex}
          isLight={swatch.isLight}
          className="h-full w-full"
        />
      </span>
    );
  }

  return (
    <VehicleSvg
      kind={kind}
      fill={swatch.hex}
      isLight={swatch.isLight}
      className={cn("shrink-0", PLAIN_SIZES[size], className)}
    />
  );
}
