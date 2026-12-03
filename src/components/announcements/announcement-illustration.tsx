import type { AnnouncementIcon } from "@/domain/announcements/announcement";

interface AnnouncementIllustrationProps {
  icon: AnnouncementIcon;
  className?: string;
}

/**
 * Ilustración SVG alusiva para avisos del servicio (64 px por defecto).
 * Animaciones sutiles en bucle solo con transform/opacity; quietas con prefers-reduced-motion.
 * Decorativa (`aria-hidden="true"`): el texto del aviso ya comunica lo importante.
 */
export function AnnouncementIllustration({
  icon,
  className = "size-16 shrink-0",
}: AnnouncementIllustrationProps) {
  switch (icon) {
    case "RAIN":
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <path
            d="M18 36h27a9 9 0 0 0 1.4-17.9A13 13 0 0 0 21.6 15a10 10 0 0 0-3.6 21Z"
            fill="#0b5e70"
            fillOpacity="0.16"
            stroke="#5c3900"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          <g stroke="#0a88b8" strokeWidth="3" strokeLinecap="round">
            <line x1="22" y1="42" x2="19" y2="50" className="notice-anim-drop-1" />
            <line x1="33" y1="42" x2="30" y2="50" className="notice-anim-drop-2" />
            <line x1="44" y1="42" x2="41" y2="50" className="notice-anim-drop-3" />
          </g>
        </svg>
      );

    case "STORM":
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <path
            d="M17 34h29a8.5 8.5 0 0 0 1.3-16.9A12.5 12.5 0 0 0 23.2 14a9.5 9.5 0 0 0-6.2 20Z"
            fill="#5c3900"
            fillOpacity="0.18"
            stroke="#5c3900"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          <path
            d="M35 31 25 46h8l-3 12 13-17h-8l3-10Z"
            fill="#f5ad0a"
            stroke="#5c3900"
            strokeWidth="2"
            strokeLinejoin="round"
            className="notice-anim-bolt"
          />
        </svg>
      );

    case "WIND":
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <g stroke="#0b5e70" strokeWidth="3" strokeLinecap="round">
            <path d="M10 24h29a6 6 0 1 0-6-6" className="notice-anim-wind-1" />
            <path
              d="M14 34h36a6.5 6.5 0 1 1-6.5 6.5"
              stroke="#5c3900"
              className="notice-anim-wind-2"
            />
            <path d="M18 45h18a5 5 0 1 1-5 5" className="notice-anim-wind-1" />
          </g>
        </svg>
      );

    case "FOG":
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <path
            d="M18 30h28a7.5 7.5 0 0 0 1-14.9A11.5 11.5 0 0 0 24.4 13a8.5 8.5 0 0 0-6.4 17Z"
            fill="#5c3900"
            fillOpacity="0.14"
            stroke="#5c3900"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          <g stroke="#5c3900" strokeWidth="3" strokeLinecap="round">
            <line x1="12" y1="38" x2="48" y2="38" className="notice-anim-fog-1" />
            <line x1="18" y1="46" x2="52" y2="46" className="notice-anim-fog-2" />
            <line x1="14" y1="54" x2="42" y2="54" className="notice-anim-fog-1" />
          </g>
        </svg>
      );

    case "WAVES":
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <path
            d="M8 26c5-5 11-5 16 0s11 5 16 0 11-5 16 0"
            stroke="#0a88b8"
            strokeWidth="3.5"
            strokeLinecap="round"
            className="notice-anim-wave-1"
          />
          <path
            d="M8 38c5-5 11-5 16 0s11 5 16 0 11-5 16 0"
            stroke="#0b5e70"
            strokeWidth="3.5"
            strokeLinecap="round"
            className="notice-anim-wave-2"
          />
          <path
            d="M12 50c5-4 10-4 15 0s10 4 15 0 10-4 12 0"
            stroke="#5c3900"
            strokeWidth="3"
            strokeLinecap="round"
            className="notice-anim-wave-1"
          />
        </svg>
      );

    case "HEAT":
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <g stroke="#d97706" strokeWidth="3" strokeLinecap="round" className="notice-anim-sun">
            <line x1="32" y1="8" x2="32" y2="14" />
            <line x1="32" y1="50" x2="32" y2="56" />
            <line x1="8" y1="32" x2="14" y2="32" />
            <line x1="50" y1="32" x2="56" y2="32" />
            <line x1="15" y1="15" x2="19.5" y2="19.5" />
            <line x1="44.5" y1="44.5" x2="49" y2="49" />
            <line x1="49" y1="15" x2="44.5" y2="19.5" />
            <line x1="19.5" y1="44.5" x2="15" y2="49" />
          </g>
          <circle cx="32" cy="32" r="12" fill="#f5ad0a" stroke="#5c3900" strokeWidth="2.5" />
        </svg>
      );

    case "MAINTENANCE":
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <g className="notice-anim-float">
            <path
              d="M44.5 14.5a10 10 0 0 0-12.3 12.3L16 43a4.2 4.2 0 1 0 6 6l16.2-16.2a10 10 0 0 0 12.3-12.3l-5.8 5.8-4.5-1.5-1.5-4.5 5.8-5.8Z"
              fill="#5c3900"
              fillOpacity="0.16"
              stroke="#5c3900"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            <circle cx="19" cy="46" r="1.8" fill="#5c3900" />
          </g>
        </svg>
      );

    case "SCHEDULE":
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <g className="notice-anim-float">
            <circle
              cx="32"
              cy="32"
              r="20"
              fill="#ffffff"
              fillOpacity="0.65"
              stroke="#5c3900"
              strokeWidth="2.75"
            />
            <path
              d="M32 20v12l8 5"
              stroke="#0b5e70"
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="32" cy="32" r="2.5" fill="#5c3900" />
          </g>
        </svg>
      );

    case "INFO":
    default:
      return (
        <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <g className="notice-anim-float">
            <circle
              cx="32"
              cy="32"
              r="20"
              fill="#ffffff"
              fillOpacity="0.6"
              stroke="#5c3900"
              strokeWidth="2.75"
            />
            <line
              x1="32"
              y1="29"
              x2="32"
              y2="43"
              stroke="#0b5e70"
              strokeWidth="3.5"
              strokeLinecap="round"
            />
            <circle cx="32" cy="21.5" r="2.4" fill="#5c3900" />
          </g>
        </svg>
      );
  }
}

/** Ilustración de alerta de suspensión (rojo). */
export function SuspensionIllustration({ className = "size-14 shrink-0" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
      <g className="notice-anim-float">
        <path
          d="M32 10 55 50a3 3 0 0 1-2.6 4.5H11.6A3 3 0 0 1 9 50L32 10Z"
          fill="#7a1414"
          fillOpacity="0.14"
          stroke="#7a1414"
          strokeWidth="2.75"
          strokeLinejoin="round"
        />
        <line
          x1="32"
          y1="25"
          x2="32"
          y2="38"
          stroke="#7a1414"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
        <circle cx="32" cy="45" r="2.3" fill="#7a1414" />
      </g>
    </svg>
  );
}
