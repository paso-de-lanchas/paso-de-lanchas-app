import {
  DEFAULT_VEHICLE_COLOR,
  vehicleColorFromName,
  vehicleKindFromTypeName,
  type VehicleKind,
} from "@/domain/vehicles/vehicle-appearance";
import type { VehicleBodyStyle } from "@/domain/vehicles/vehicle-catalog";
import { cn } from "@/lib/utils";

export interface VehicleIconProps {
  /** Nombre del tipo de vehículo (p. ej. "Automóvil", "Motocicleta"). */
  typeName?: string | null;
  /** Color en texto libre capturado por el pasajero (p. ej. "Rojo vino", "Blanco"). */
  color?: string | null;
  /** Carrocería específica resuelta con `bodyStyleFor` (si se omite, se infiere de `typeName`). */
  bodyStyle?: VehicleBodyStyle;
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

function fallbackBodyStyle(kind: VehicleKind): VehicleBodyStyle {
  switch (kind) {
    case "PICKUP":
      return "PICKUP";
    case "MOTORCYCLE":
      return "MOTO_STREET";
    case "BICYCLE":
      return "BICYCLE";
    case "CAR":
    default:
      return "SEDAN";
  }
}

function VehicleSvg({
  bodyStyle,
  fill,
  isLight,
  className,
}: {
  bodyStyle: VehicleBodyStyle;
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

  switch (bodyStyle) {
    case "HATCHBACK":
      return (
        <svg viewBox="0 0 64 40" fill="none" aria-hidden="true" className={className}>
          {/* Hatchback compacto: cajuela corta y caída trasera pronunciada */}
          <path
            d="M11 27V17.5C11 16 11.7 14.5 12.8 13.5L17 9.8C18 9 19.3 8.5 20.6 8.5H36.5C38.3 8.5 40 9.3 41.1 10.7L46.5 17.4L53.2 18.6C55.4 19 57 20.9 57 23.1V27C57 28.1 56.1 29 55 29H13C11.9 29 11 28.1 11 27Z"
            fill={fill}
            stroke={stroke}
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path
            d="M16.2 17L19.4 11.8C19.8 11.3 20.4 11 21 11H35.8C36.6 11 37.4 11.4 37.9 12L42.2 17H16.2Z"
            fill={windowFill}
            stroke={detailStroke}
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <line x1="29" y1="11" x2="29" y2="17" stroke={detailStroke} strokeWidth="1.6" />
          <rect x="53.2" y="21.2" width="3.2" height="3" rx="1" fill="#F5AD0A" />
          <circle cx="20.5" cy="29.5" r="5.5" fill={tireFill} stroke={stroke} strokeWidth="1.8" />
          <circle cx="20.5" cy="29.5" r="2.2" fill={rimFill} />
          <circle cx="46.5" cy="29.5" r="5.5" fill={tireFill} stroke={stroke} strokeWidth="1.8" />
          <circle cx="46.5" cy="29.5" r="2.2" fill={rimFill} />
        </svg>
      );

    case "SUV":
      return (
        <svg viewBox="0 0 64 40" fill="none" aria-hidden="true" className={className}>
          {/* Barra portaequipaje */}
          <line
            x1="15"
            y1="7"
            x2="38"
            y2="7"
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          {/* SUV: cabina alta y alargada con mayor altura al piso */}
          <path
            d="M8 26.5V14.5C8 11.5 10.2 9 13.2 9H39C40.9 9 42.6 10 43.6 11.6L47.5 17.2L54.2 18.2C56.4 18.5 58 20.4 58 22.6V26.5C58 27.6 57.1 28.5 56 28.5H10C8.9 28.5 8 27.6 8 26.5Z"
            fill={fill}
            stroke={stroke}
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path
            d="M12.5 17V12.5C12.5 11.9 13 11.5 13.6 11.5H38.2C39 11.5 39.8 11.9 40.3 12.6L43.5 17H12.5Z"
            fill={windowFill}
            stroke={detailStroke}
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <line x1="23" y1="11.5" x2="23" y2="17" stroke={detailStroke} strokeWidth="1.6" />
          <line x1="33.5" y1="11.5" x2="33.5" y2="17" stroke={detailStroke} strokeWidth="1.6" />
          <rect x="54.2" y="20.5" width="3.2" height="3.2" rx="1" fill="#F5AD0A" />
          <circle cx="18.5" cy="29.5" r="6" fill={tireFill} stroke={stroke} strokeWidth="1.8" />
          <circle cx="18.5" cy="29.5" r="2.4" fill={rimFill} />
          <circle cx="47" cy="29.5" r="6" fill={tireFill} stroke={stroke} strokeWidth="1.8" />
          <circle cx="47" cy="29.5" r="2.4" fill={rimFill} />
        </svg>
      );

    case "VAN":
      return (
        <svg viewBox="0 0 64 40" fill="none" aria-hidden="true" className={className}>
          {/* Van / minivan de perfil alto y largo */}
          <path
            d="M6 27V12C6 9.8 7.8 8 10 8H43.5C45.5 8 47.3 9.1 48.2 10.9L52.2 18L55.5 19.2C57 19.8 58 21.2 58 22.8V27C58 28.1 57.1 29 56 29H8C6.9 29 6 28.1 6 27Z"
            fill={fill}
            stroke={stroke}
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path
            d="M10.5 17.2V11.8C10.5 11.2 11 10.8 11.6 10.8H43C43.9 10.8 44.7 11.3 45.2 12.1L48.4 17.2H10.5Z"
            fill={windowFill}
            stroke={detailStroke}
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <line x1="22" y1="10.8" x2="22" y2="17.2" stroke={detailStroke} strokeWidth="1.6" />
          <line x1="35" y1="10.8" x2="35" y2="27" stroke={detailStroke} strokeWidth="1.6" />
          <rect x="54.2" y="21" width="3.2" height="3" rx="1" fill="#F5AD0A" />
          <circle cx="17.5" cy="29.5" r="5.6" fill={tireFill} stroke={stroke} strokeWidth="1.8" />
          <circle cx="17.5" cy="29.5" r="2.2" fill={rimFill} />
          <circle cx="47.5" cy="29.5" r="5.6" fill={tireFill} stroke={stroke} strokeWidth="1.8" />
          <circle cx="47.5" cy="29.5" r="2.2" fill={rimFill} />
        </svg>
      );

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
          <path
            d="M31 12.2H40.5C41.4 12.2 42.2 12.7 42.6 13.5L45.1 18H31V12.2Z"
            fill={windowFill}
            stroke={detailStroke}
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <line
            x1="27"
            y1="18"
            x2="27"
            y2="27"
            stroke={detailStroke}
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <rect x="54.2" y="20.5" width="3.2" height="3.2" rx="1" fill="#F5AD0A" />
          <circle cx="17.5" cy="29.5" r="6" fill={tireFill} stroke={stroke} strokeWidth="1.8" />
          <circle cx="17.5" cy="29.5" r="2.4" fill={rimFill} />
          <circle cx="47.5" cy="29.5" r="6" fill={tireFill} stroke={stroke} strokeWidth="1.8" />
          <circle cx="47.5" cy="29.5" r="2.4" fill={rimFill} />
        </svg>
      );

    case "MOTO_SCOOTER":
      return (
        <svg viewBox="0 0 64 40" fill="none" aria-hidden="true" className={className}>
          {/* Motoneta: ruedas más chicas, piso plano y escudo frontal */}
          <circle cx="17" cy="30" r="5.4" fill={tireFill} stroke={stroke} strokeWidth="1.8" />
          <circle cx="17" cy="30" r="2.2" fill={rimFill} />
          <circle cx="47" cy="30" r="5.4" fill={tireFill} stroke={stroke} strokeWidth="1.8" />
          <circle cx="47" cy="30" r="2.2" fill={rimFill} />
          {/* Manubrio */}
          <path
            d="M42.5 14L40 10.5H36"
            stroke={stroke}
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Carrocería paso libre */}
          <path
            d="M11 22.5C12.5 19.5 16.5 18.5 22 18.5H31L33 27.5H40.5L42.5 14.5H46.5L49.5 25.5C47 23.5 43.5 24 42 27.5V29.5H27.5L26 25.5H13C11.2 25.5 10.2 24 11 22.5Z"
            fill={fill}
            stroke={stroke}
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          {/* Asiento */}
          <path d="M16 18.2H29.5" stroke={stroke} strokeWidth="3.2" strokeLinecap="round" />
          {/* Faro */}
          <circle cx="46.2" cy="14.5" r="2.1" fill="#F5AD0A" stroke={stroke} strokeWidth="1.4" />
        </svg>
      );

    case "MOTO_WORK":
      return (
        <svg viewBox="0 0 64 40" fill="none" aria-hidden="true" className={className}>
          {/* Moto de trabajo: asiento recto y parrilla trasera */}
          <circle cx="16" cy="28.5" r="6.6" fill={tireFill} stroke={stroke} strokeWidth="1.8" />
          <circle cx="16" cy="28.5" r="3" fill={rimFill} />
          <circle cx="48" cy="28.5" r="6.6" fill={tireFill} stroke={stroke} strokeWidth="1.8" />
          <circle cx="48" cy="28.5" r="3" fill={rimFill} />
          {/* Parrilla trasera */}
          <path
            d="M8.5 18.5H16.5M10.5 18.5L13 23"
            stroke={stroke}
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          {/* Motor y escape */}
          <path
            d="M16 28.5H31L34.5 22H24.5L20.5 26"
            stroke={detailStroke}
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Horquilla y manubrio recto */}
          <path
            d="M48 28.5L42 12H37.5"
            stroke={stroke}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Tanque clásico y tapas laterales */}
          <path
            d="M17 20H30L34 15.2C36 14 39.5 14 41.2 15.8L43.2 19.5L36 24H22.5L17 22.5V20Z"
            fill={fill}
            stroke={stroke}
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path d="M16.5 19.2H29.5" stroke={stroke} strokeWidth="3.2" strokeLinecap="round" />
          <circle cx="44.8" cy="14.5" r="2.2" fill="#F5AD0A" stroke={stroke} strokeWidth="1.4" />
        </svg>
      );

    case "MOTO_OFFROAD":
      return (
        <svg viewBox="0 0 64 40" fill="none" aria-hidden="true" className={className}>
          {/* Doble propósito / enduro: suspensión alta y salpicadera elevada */}
          <circle cx="15" cy="29" r="6.6" fill={tireFill} stroke={stroke} strokeWidth="1.8" />
          <circle cx="15" cy="29" r="3" fill={rimFill} />
          <circle cx="49" cy="29" r="6.6" fill={tireFill} stroke={stroke} strokeWidth="1.8" />
          <circle cx="49" cy="29" r="3" fill={rimFill} />
          {/* Suspensión alta */}
          <path
            d="M15 29L25.5 20.5H36L49 29"
            stroke={detailStroke}
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M49 29L40.5 10.5H35.5"
            stroke={stroke}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Salpicadera delantera alta */}
          <path
            d="M43 17.5C46 16.5 50 17 53 19"
            stroke={fill}
            strokeWidth="3"
            strokeLinecap="round"
          />
          {/* Carrocería elevada */}
          <path
            d="M10.5 18L20 17.5L28 18.5L34.5 13.5C36.8 12.2 39.8 12.8 41.5 14.8L43.5 18.5L35 22.5H24L13 20.5L10.5 18Z"
            fill={fill}
            stroke={stroke}
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path d="M18.5 17.5L29 18.2" stroke={stroke} strokeWidth="3" strokeLinecap="round" />
          <circle cx="43.8" cy="13.5" r="2" fill="#F5AD0A" stroke={stroke} strokeWidth="1.4" />
        </svg>
      );

    case "MOTO_STREET":
      return (
        <svg viewBox="0 0 64 40" fill="none" aria-hidden="true" className={className}>
          {/* Moto de calle / deportiva */}
          <circle cx="15.5" cy="28.5" r="6.8" fill={tireFill} stroke={stroke} strokeWidth="1.8" />
          <circle cx="15.5" cy="28.5" r="3.1" fill={rimFill} />
          <circle cx="48.5" cy="28.5" r="6.8" fill={tireFill} stroke={stroke} strokeWidth="1.8" />
          <circle cx="48.5" cy="28.5" r="3.1" fill={rimFill} />
          <path
            d="M16 28.5H30L34 22.5H24L20 26"
            stroke={detailStroke}
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M48.5 28.5L41.5 11.5H36.5"
            stroke={stroke}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M11 21C14 19.5 18.5 19.5 22 21L29 21.5L34.5 15.5C36.8 14 40.2 14.2 42.2 16L45 19.5L36.5 24.5H23.5L13 24.5C11.4 24.5 10.2 22.5 11 21Z"
            fill={fill}
            stroke={stroke}
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path d="M17.5 19.8H28.5" stroke={stroke} strokeWidth="3.2" strokeLinecap="round" />
          <circle cx="44.8" cy="14.5" r="2.2" fill="#F5AD0A" stroke={stroke} strokeWidth="1.4" />
        </svg>
      );

    case "BICYCLE":
      return (
        <svg viewBox="0 0 64 40" fill="none" aria-hidden="true" className={className}>
          <circle cx="15.5" cy="28" r="7.5" stroke={stroke} strokeWidth="2.6" />
          <circle cx="15.5" cy="28" r="1.8" fill={stroke} />
          <circle cx="48.5" cy="28" r="7.5" stroke={stroke} strokeWidth="2.6" />
          <circle cx="48.5" cy="28" r="1.8" fill={stroke} />
          {isLight && (
            <path
              d="M15.5 28L27 16H41.5L31 28H15.5ZM31 28L25 13M48.5 28L41.5 16L43.5 11.5"
              stroke={stroke}
              strokeWidth="4.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          <path
            d="M15.5 28L27 16H41.5L31 28H15.5ZM31 28L25 13M48.5 28L41.5 16L43.5 11.5"
            stroke={fill}
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M21.5 12.5H28.5M40.5 11.5H47"
            stroke={stroke}
            strokeWidth="2.6"
            strokeLinecap="round"
          />
          <circle cx="31" cy="28" r="2.4" fill={rimFill} stroke={stroke} strokeWidth="1.6" />
        </svg>
      );

    case "SEDAN":
    default:
      return (
        <svg viewBox="0 0 64 40" fill="none" aria-hidden="true" className={className}>
          {/* Sedán de 3 volúmenes: cajuela, cabina y cofre */}
          <path
            d="M7 27V21.5C7 19.6 8.4 18 10.3 17.8L16.5 17L22.5 10.8C23.6 9.6 25.1 9 26.8 9H38.5C40.2 9 41.8 9.7 42.9 11L48 17.2L54.2 18.2C56.4 18.6 58 20.4 58 22.7V27C58 28.1 57.1 29 56 29H9C7.9 29 7 28.1 7 27Z"
            fill={fill}
            stroke={stroke}
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path
            d="M20.5 17.2L24.8 12.5C25.3 12 26 11.8 26.7 11.8H37.8C38.6 11.8 39.3 12.1 39.8 12.7L43.8 17.2H20.5Z"
            fill={windowFill}
            stroke={detailStroke}
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <line x1="32.5" y1="11.8" x2="32.5" y2="17.2" stroke={detailStroke} strokeWidth="1.6" />
          <rect x="54.2" y="21" width="3.2" height="3" rx="1" fill="#F5AD0A" />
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
  bodyStyle,
  size = "md",
  variant = "plain",
  className,
}: VehicleIconProps) {
  const kind = vehicleKindFromTypeName(typeName ?? "");
  const resolvedStyle = bodyStyle ?? fallbackBodyStyle(kind);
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
          bodyStyle={resolvedStyle}
          fill={swatch.hex}
          isLight={swatch.isLight}
          className="h-full w-full"
        />
      </span>
    );
  }

  return (
    <VehicleSvg
      bodyStyle={resolvedStyle}
      fill={swatch.hex}
      isLight={swatch.isLight}
      className={cn("shrink-0", PLAIN_SIZES[size], className)}
    />
  );
}
