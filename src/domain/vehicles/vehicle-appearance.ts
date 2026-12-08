/**
 * Reglas puras para representar visualmente un vehículo según su tipo y color en texto libre.
 */

export type VehicleKind = "CAR" | "PICKUP" | "MOTORCYCLE" | "BICYCLE";

export interface VehicleColorSwatch {
  hex: string;
  /** true para colores claros que necesitan contorno oscuro para mantener contraste. */
  isLight: boolean;
}

/** Tono neutro de marca cuando no se reconoce el color capturado por el pasajero. */
export const DEFAULT_VEHICLE_COLOR: VehicleColorSwatch = {
  hex: "#4E6E85",
  isLight: false,
};

function normalizeText(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Determina la silueta del vehículo a partir del nombre del tipo en BD
 * ("Automóvil", "Camioneta", "Motocicleta", "Bicicleta", etc.), sin depender de acentos ni mayúsculas.
 */
export function vehicleKindFromTypeName(name: string): VehicleKind {
  const normalized = normalizeText(name);
  if (!normalized) return "CAR";

  if (
    normalized.includes("camioneta") ||
    normalized.includes("pickup") ||
    normalized.includes("pick up") ||
    normalized.includes("suv") ||
    normalized.includes("van")
  ) {
    return "PICKUP";
  }

  if (normalized.includes("moto")) {
    return "MOTORCYCLE";
  }

  if (normalized.includes("bici")) {
    return "BICYCLE";
  }

  return "CAR";
}

interface ColorEntry {
  terms: readonly string[];
  swatch: VehicleColorSwatch;
}

/**
 * Paleta de colores comunes de vehículos en México.
 * Las frases compuestas van primero para que "rojo vino" o "azul marino" ganen sobre "rojo" o "azul".
 */
const COLOR_ENTRIES: readonly ColorEntry[] = [
  {
    terms: ["azul marino", "marino"],
    swatch: { hex: "#1B365D", isLight: false },
  },
  {
    terms: ["azul cielo", "celeste", "cielo"],
    swatch: { hex: "#5FA8D3", isLight: true },
  },
  {
    terms: ["rojo vino", "vino", "guinda", "tinto", "tinta", "burgundy"],
    swatch: { hex: "#7A1E2E", isLight: false },
  },
  {
    terms: ["gris plata", "plata", "plateado", "plateada"],
    swatch: { hex: "#B9C2CA", isLight: true },
  },
  {
    terms: ["gris oscuro", "gris oxford", "oxford", "grafito"],
    swatch: { hex: "#4B5563", isLight: false },
  },
  {
    terms: ["blanco", "blanca", "perla", "marfil"],
    swatch: { hex: "#F7F9FB", isLight: true },
  },
  {
    terms: ["negro", "negra"],
    swatch: { hex: "#1F2933", isLight: false },
  },
  {
    terms: ["gris", "plomo"],
    swatch: { hex: "#7A8691", isLight: false },
  },
  {
    terms: ["rojo", "roja", "carmesi"],
    swatch: { hex: "#C83E2B", isLight: false },
  },
  {
    terms: ["azul"],
    swatch: { hex: "#2563A6", isLight: false },
  },
  {
    terms: ["verde"],
    swatch: { hex: "#2E7D4F", isLight: false },
  },
  {
    terms: ["amarillo", "amarilla"],
    swatch: { hex: "#E5B422", isLight: true },
  },
  {
    terms: ["naranja", "anaranjado", "anaranjada"],
    swatch: { hex: "#DF6B27", isLight: false },
  },
  {
    terms: ["cafe", "marron", "chocolate", "bronce"],
    swatch: { hex: "#6F4E37", isLight: false },
  },
  {
    terms: ["beige", "arena", "crema", "champan", "champagne"],
    swatch: { hex: "#D6C5A7", isLight: true },
  },
  {
    terms: ["dorado", "dorada", "oro"],
    swatch: { hex: "#C99A2E", isLight: true },
  },
  {
    terms: ["morado", "morada", "violeta", "purpura", "lila"],
    swatch: { hex: "#6D3B8E", isLight: false },
  },
  {
    terms: ["rosa", "rosado", "rosada", "fiusha", "magenta"],
    swatch: { hex: "#D96B98", isLight: true },
  },
];

function containsPhrase(haystack: string, phrase: string): boolean {
  const paddedHaystack = ` ${haystack} `;
  return paddedHaystack.includes(` ${phrase} `);
}

/**
 * Mapea un color en texto libre ("Gris", "blanco", "Rojo vino", "azul marino"…)
 * a un hex legible y si es claro. Devuelve null si no se reconoce.
 */
export function vehicleColorFromName(text: string): VehicleColorSwatch | null {
  const normalized = normalizeText(text);
  if (!normalized) return null;

  for (const entry of COLOR_ENTRIES) {
    for (const term of entry.terms) {
      if (containsPhrase(normalized, term)) {
        return entry.swatch;
      }
    }
  }

  return null;
}

/**
 * Colores que se pueden elegir en los formularios (vehículos del pasajero y embarcaciones).
 * Cada nombre coincide con un término de la paleta, así el ícono siempre lo dibuja.
 */
export const COLOR_OPTIONS = [
  "Blanco",
  "Negro",
  "Gris",
  "Gris plata",
  "Gris oscuro",
  "Rojo",
  "Rojo vino",
  "Azul",
  "Azul marino",
  "Azul cielo",
  "Verde",
  "Amarillo",
  "Naranja",
  "Café",
  "Beige",
  "Dorado",
  "Morado",
  "Rosa",
] as const;

export type ColorOption = (typeof COLOR_OPTIONS)[number];

export function isColorOption(value: string): value is ColorOption {
  return (COLOR_OPTIONS as readonly string[]).includes(value);
}

/**
 * Lleva un color capturado antes como texto libre ("blanca", "Plateado", "guinda") a la opción
 * de la lista con el mismo tono, para preseleccionarlo al editar. `""` si no se reconoce.
 */
export function canonicalColorOption(text: string | null | undefined): ColorOption | "" {
  if (!text) return "";
  const exact = COLOR_OPTIONS.find((option) => normalizeText(option) === normalizeText(text));
  if (exact) return exact;
  const swatch = vehicleColorFromName(text);
  if (!swatch) return "";
  return COLOR_OPTIONS.find((option) => vehicleColorFromName(option)?.hex === swatch.hex) ?? "";
}
