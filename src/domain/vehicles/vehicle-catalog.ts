import type { VehicleKind } from "./vehicle-appearance";

/**
 * Catálogo puro de marcas y modelos más comunes en México (2015–2026) con su carrocería
 * para ilustrar vehículos sin logotipos ni fotos de fabricantes.
 */

export type VehicleBodyStyle =
  | "SEDAN"
  | "HATCHBACK"
  | "SUV"
  | "PICKUP"
  | "VAN"
  | "MOTO_STREET"
  | "MOTO_SCOOTER"
  | "MOTO_WORK"
  | "MOTO_OFFROAD"
  | "BICYCLE";

interface CatalogModelEntry {
  model: string;
  bodyStyle: VehicleBodyStyle;
}

interface CatalogBrandEntry {
  brand: string;
  aliases?: readonly string[];
  models: readonly CatalogModelEntry[];
}

const AUTO_CATALOG: readonly CatalogBrandEntry[] = [
  {
    brand: "Nissan",
    models: [
      { model: "Versa", bodyStyle: "SEDAN" },
      { model: "Sentra", bodyStyle: "SEDAN" },
      { model: "March", bodyStyle: "HATCHBACK" },
      { model: "Kicks", bodyStyle: "SUV" },
      { model: "X-Trail", bodyStyle: "SUV" },
      { model: "NP300", bodyStyle: "PICKUP" },
    ],
  },
  {
    brand: "Chevrolet",
    models: [
      { model: "Aveo", bodyStyle: "SEDAN" },
      { model: "Onix", bodyStyle: "SEDAN" },
      { model: "Beat", bodyStyle: "HATCHBACK" },
      { model: "Spark", bodyStyle: "HATCHBACK" },
      { model: "Trax", bodyStyle: "SUV" },
      { model: "Tracker", bodyStyle: "SUV" },
      { model: "Captiva", bodyStyle: "SUV" },
      { model: "S10", bodyStyle: "PICKUP" },
    ],
  },
  {
    brand: "Volkswagen",
    aliases: ["VW"],
    models: [
      { model: "Jetta", bodyStyle: "SEDAN" },
      { model: "Vento", bodyStyle: "SEDAN" },
      { model: "Virtus", bodyStyle: "SEDAN" },
      { model: "Polo", bodyStyle: "HATCHBACK" },
      { model: "Gol", bodyStyle: "HATCHBACK" },
      { model: "Taos", bodyStyle: "SUV" },
      { model: "Tiguan", bodyStyle: "SUV" },
      { model: "T-Cross", bodyStyle: "SUV" },
      { model: "Saveiro", bodyStyle: "PICKUP" },
    ],
  },
  {
    brand: "Toyota",
    models: [
      { model: "Yaris", bodyStyle: "SEDAN" },
      { model: "Corolla", bodyStyle: "SEDAN" },
      { model: "Camry", bodyStyle: "SEDAN" },
      { model: "RAV4", bodyStyle: "SUV" },
      { model: "Hilux", bodyStyle: "PICKUP" },
      { model: "Tacoma", bodyStyle: "PICKUP" },
      { model: "Avanza", bodyStyle: "VAN" },
      { model: "Hiace", bodyStyle: "VAN" },
    ],
  },
  {
    brand: "Honda",
    models: [
      { model: "City", bodyStyle: "SEDAN" },
      { model: "Civic", bodyStyle: "SEDAN" },
      { model: "HR-V", bodyStyle: "SUV" },
      { model: "CR-V", bodyStyle: "SUV" },
      { model: "BR-V", bodyStyle: "SUV" },
    ],
  },
  {
    brand: "Mazda",
    models: [
      { model: "Mazda 2", bodyStyle: "HATCHBACK" },
      { model: "Mazda 3", bodyStyle: "SEDAN" },
      { model: "CX-3", bodyStyle: "SUV" },
      { model: "CX-30", bodyStyle: "SUV" },
      { model: "CX-5", bodyStyle: "SUV" },
    ],
  },
  {
    brand: "Kia",
    models: [
      { model: "Rio", bodyStyle: "SEDAN" },
      { model: "Forte", bodyStyle: "SEDAN" },
      { model: "Soluto", bodyStyle: "SEDAN" },
      { model: "Seltos", bodyStyle: "SUV" },
      { model: "Sportage", bodyStyle: "SUV" },
      { model: "K3", bodyStyle: "SEDAN" },
    ],
  },
  {
    brand: "Hyundai",
    models: [
      { model: "Grand i10", bodyStyle: "HATCHBACK" },
      { model: "Accent", bodyStyle: "SEDAN" },
      { model: "Creta", bodyStyle: "SUV" },
      { model: "Tucson", bodyStyle: "SUV" },
      { model: "Elantra", bodyStyle: "SEDAN" },
    ],
  },
  {
    brand: "Ford",
    models: [
      { model: "Figo", bodyStyle: "SEDAN" },
      { model: "Fiesta", bodyStyle: "HATCHBACK" },
      { model: "EcoSport", bodyStyle: "SUV" },
      { model: "Escape", bodyStyle: "SUV" },
      { model: "Ranger", bodyStyle: "PICKUP" },
      { model: "Lobo", bodyStyle: "PICKUP" },
      { model: "Transit", bodyStyle: "VAN" },
    ],
  },
  {
    brand: "Renault",
    models: [
      { model: "Kwid", bodyStyle: "HATCHBACK" },
      { model: "Logan", bodyStyle: "SEDAN" },
      { model: "Stepway", bodyStyle: "HATCHBACK" },
      { model: "Duster", bodyStyle: "SUV" },
      { model: "Oroch", bodyStyle: "PICKUP" },
    ],
  },
  {
    brand: "Suzuki",
    models: [
      { model: "Swift", bodyStyle: "HATCHBACK" },
      { model: "Ignis", bodyStyle: "HATCHBACK" },
      { model: "Vitara", bodyStyle: "SUV" },
      { model: "Ertiga", bodyStyle: "VAN" },
    ],
  },
  {
    brand: "MG",
    models: [
      { model: "MG3", bodyStyle: "HATCHBACK" },
      { model: "MG5", bodyStyle: "SEDAN" },
      { model: "ZS", bodyStyle: "SUV" },
      { model: "HS", bodyStyle: "SUV" },
    ],
  },
  {
    brand: "Mitsubishi",
    models: [
      { model: "Mirage", bodyStyle: "HATCHBACK" },
      { model: "L200", bodyStyle: "PICKUP" },
      { model: "Outlander", bodyStyle: "SUV" },
    ],
  },
  {
    brand: "Jeep",
    models: [
      { model: "Compass", bodyStyle: "SUV" },
      { model: "Wrangler", bodyStyle: "SUV" },
      { model: "Renegade", bodyStyle: "SUV" },
    ],
  },
  {
    brand: "Dodge/RAM",
    aliases: ["Dodge", "RAM"],
    models: [
      { model: "Attitude", bodyStyle: "SEDAN" },
      { model: "700", bodyStyle: "PICKUP" },
      { model: "1500", bodyStyle: "PICKUP" },
    ],
  },
  {
    brand: "Chirey",
    models: [
      { model: "Tiggo 2", bodyStyle: "SUV" },
      { model: "Tiggo 4", bodyStyle: "SUV" },
      { model: "Tiggo 7", bodyStyle: "SUV" },
    ],
  },
  {
    brand: "BYD",
    models: [
      { model: "Dolphin Mini", bodyStyle: "HATCHBACK" },
      { model: "Song Plus", bodyStyle: "SUV" },
    ],
  },
  {
    brand: "JAC",
    models: [
      { model: "Sei2", bodyStyle: "SUV" },
      { model: "Frison T6", bodyStyle: "PICKUP" },
    ],
  },
];

const MOTO_CATALOG: readonly CatalogBrandEntry[] = [
  {
    brand: "Italika",
    models: [
      { model: "FT150", bodyStyle: "MOTO_WORK" },
      { model: "DM150", bodyStyle: "MOTO_OFFROAD" },
      { model: "WS150", bodyStyle: "MOTO_SCOOTER" },
      { model: "150Z", bodyStyle: "MOTO_STREET" },
      { model: "Vort-X 200", bodyStyle: "MOTO_STREET" },
      { model: "DS150", bodyStyle: "MOTO_SCOOTER" },
      { model: "AT110", bodyStyle: "MOTO_SCOOTER" },
    ],
  },
  {
    brand: "Honda",
    models: [
      { model: "Cargo 150", bodyStyle: "MOTO_WORK" },
      { model: "Navi", bodyStyle: "MOTO_SCOOTER" },
      { model: "CB190R", bodyStyle: "MOTO_STREET" },
      { model: "XR150L", bodyStyle: "MOTO_OFFROAD" },
      { model: "Dio", bodyStyle: "MOTO_SCOOTER" },
    ],
  },
  {
    brand: "Yamaha",
    models: [
      { model: "FZ", bodyStyle: "MOTO_STREET" },
      { model: "YBR125", bodyStyle: "MOTO_WORK" },
      { model: "Crypton", bodyStyle: "MOTO_SCOOTER" },
      { model: "NMAX", bodyStyle: "MOTO_SCOOTER" },
      { model: "XTZ125", bodyStyle: "MOTO_OFFROAD" },
    ],
  },
  {
    brand: "Suzuki",
    models: [
      { model: "GN125", bodyStyle: "MOTO_WORK" },
      { model: "Gixxer", bodyStyle: "MOTO_STREET" },
    ],
  },
  {
    brand: "Vento",
    models: [
      { model: "Workman", bodyStyle: "MOTO_WORK" },
      { model: "Rocketman", bodyStyle: "MOTO_STREET" },
      { model: "Tornado", bodyStyle: "MOTO_STREET" },
    ],
  },
  {
    brand: "Bajaj",
    models: [
      { model: "Pulsar NS200", bodyStyle: "MOTO_STREET" },
      { model: "Boxer", bodyStyle: "MOTO_WORK" },
      { model: "Dominar", bodyStyle: "MOTO_STREET" },
    ],
  },
  {
    brand: "Dinamo",
    models: [{ model: "U5", bodyStyle: "MOTO_WORK" }],
  },
  {
    brand: "Carabela",
    models: [{ model: "Rider", bodyStyle: "MOTO_STREET" }],
  },
  {
    brand: "TVS",
    models: [
      { model: "Apache", bodyStyle: "MOTO_STREET" },
      { model: "Raider", bodyStyle: "MOTO_STREET" },
    ],
  },
];

const PICKUP_STYLES: ReadonlySet<VehicleBodyStyle> = new Set(["PICKUP", "SUV", "VAN"]);

function normalizeKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

function defaultBodyStyleForKind(kind: VehicleKind): VehicleBodyStyle {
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

function catalogForKind(kind: VehicleKind): readonly CatalogBrandEntry[] {
  if (kind === "MOTORCYCLE") return MOTO_CATALOG;
  if (kind === "BICYCLE") return [];
  return AUTO_CATALOG;
}

function matchesBrand(entry: CatalogBrandEntry, normalizedBrand: string): boolean {
  if (normalizeKey(entry.brand) === normalizedBrand) return true;
  return entry.aliases?.some((alias) => normalizeKey(alias) === normalizedBrand) ?? false;
}

/** Lista las marcas sugeridas para el tipo de vehículo dado. */
export function listBrands(kind: VehicleKind): string[] {
  if (kind === "BICYCLE") return [];
  if (kind === "PICKUP") {
    return AUTO_CATALOG.filter((entry) =>
      entry.models.some((m) => PICKUP_STYLES.has(m.bodyStyle)),
    ).map((entry) => entry.brand);
  }
  return catalogForKind(kind).map((entry) => entry.brand);
}

/** Lista los modelos sugeridos para un tipo de vehículo y una marca (búsqueda sin acentos/mayúsculas). */
export function listModels(kind: VehicleKind, brand: string): string[] {
  const normalizedBrand = normalizeKey(brand);
  if (!normalizedBrand || kind === "BICYCLE") return [];

  const entry = catalogForKind(kind).find((item) => matchesBrand(item, normalizedBrand));
  if (!entry) return [];

  if (kind === "PICKUP") {
    return entry.models.filter((m) => PICKUP_STYLES.has(m.bodyStyle)).map((m) => m.model);
  }
  return entry.models.map((m) => m.model);
}

/**
 * Resuelve el estilo de carrocería para dibujar la silueta del vehículo.
 * Ignora acentos, mayúsculas y guiones; si no está en el catálogo, devuelve el estilo por defecto del tipo.
 */
export function bodyStyleFor({
  kind,
  brand,
  model,
}: {
  kind: VehicleKind;
  brand?: string | null;
  model?: string | null;
}): VehicleBodyStyle {
  if (kind === "BICYCLE") return "BICYCLE";

  const normalizedModel = normalizeKey(model ?? "");
  if (!normalizedModel) return defaultBodyStyleForKind(kind);

  const catalog = catalogForKind(kind);
  const normalizedBrand = normalizeKey(brand ?? "");

  if (normalizedBrand) {
    const brandEntry = catalog.find((entry) => matchesBrand(entry, normalizedBrand));
    if (brandEntry) {
      const exact = brandEntry.models.find((m) => normalizeKey(m.model) === normalizedModel);
      if (exact) return exact.bodyStyle;
    }
  }

  for (const entry of catalog) {
    const exact = entry.models.find((m) => normalizeKey(m.model) === normalizedModel);
    if (exact) return exact.bodyStyle;
  }

  return defaultBodyStyleForKind(kind);
}
