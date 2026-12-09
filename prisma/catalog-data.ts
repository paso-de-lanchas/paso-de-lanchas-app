/**
 * Catálogos mínimos para operar Paso de Lanchas (muelles, horarios, tipos de vehículo,
 * tarifas iniciales y parámetros del sistema).
 *
 * Compartido entre `prisma/seed.ts` (desarrollo) y `scripts/prod-setup.ts` (producción)
 * para evitar duplicación. Aquí NO van cuentas, embarcaciones de ejemplo ni avisos.
 */
import type { VehicleSpace } from "../src/domain/fleet/vehicle-space";
import { DOCK_COORDINATES } from "../src/domain/map/crossing-route";

export interface DockCatalogItem {
  code: "COA" | "VAL";
  name: string;
  latitude: string;
  longitude: string;
}

/** Muelles con coordenadas reales de OpenStreetMap. */
export const DOCKS_CATALOG: readonly DockCatalogItem[] = [
  {
    code: "COA",
    name: "Coatzacoalcos",
    latitude: DOCK_COORDINATES.COA.latitude.toFixed(6),
    longitude: DOCK_COORDINATES.COA.longitude.toFixed(6),
  },
  {
    code: "VAL",
    name: "Villa Allende",
    latitude: DOCK_COORDINATES.VAL.latitude.toFixed(6),
    longitude: DOCK_COORDINATES.VAL.longitude.toFixed(6),
  },
];

/** Horario de servicio inicial (06:00 a 22:00 todos los días, a confirmar en campo). */
export const DEFAULT_SERVICE_HOURS = {
  weekdays: [0, 1, 2, 3, 4, 5, 6] as const,
  opensAtIso: "1970-01-01T06:00:00Z",
  closesAtIso: "1970-01-01T22:00:00Z",
} as const;

export interface VehicleTypeCatalogItem {
  name: VehicleTypeName;
  space: VehicleSpace;
  requiresPlate: boolean;
}

/** Tipos de vehículo para el transbordador con el espacio compartido que ocupan. */
export const VEHICLE_TYPES_CATALOG = [
  { name: "Automóvil", space: "CAR", requiresPlate: true },
  { name: "Motocicleta", space: "SMALL", requiresPlate: true },
  { name: "Camioneta", space: "CAR", requiresPlate: true },
  { name: "Bicicleta", space: "SMALL", requiresPlate: false },
] as const satisfies readonly { name: string; space: VehicleSpace; requiresPlate: boolean }[];

export type VehicleTypeName = (typeof VEHICLE_TYPES_CATALOG)[number]["name"];

export interface DefaultFareCatalogItem {
  vesselKind: "BOAT" | "FERRY";
  category: "GENERAL" | "STUDENT" | "INAPAM" | "PEDESTRIAN" | "VEHICLE";
  vehicleTypeName: VehicleTypeName | null;
  amount: string;
}

/** Tarifas iniciales vigentes (transbordador según prensa: $15 auto, $5 moto, $1 peatón). */
export const DEFAULT_FARES_CATALOG: readonly DefaultFareCatalogItem[] = [
  { vesselKind: "BOAT", category: "GENERAL", vehicleTypeName: null, amount: "10.00" },
  { vesselKind: "BOAT", category: "STUDENT", vehicleTypeName: null, amount: "5.00" },
  { vesselKind: "BOAT", category: "INAPAM", vehicleTypeName: null, amount: "5.00" },
  { vesselKind: "FERRY", category: "PEDESTRIAN", vehicleTypeName: null, amount: "1.00" },
  { vesselKind: "FERRY", category: "VEHICLE", vehicleTypeName: "Automóvil", amount: "15.00" },
  { vesselKind: "FERRY", category: "VEHICLE", vehicleTypeName: "Motocicleta", amount: "5.00" },
  { vesselKind: "FERRY", category: "VEHICLE", vehicleTypeName: "Camioneta", amount: "20.00" },
];

/** Reglas configurables del sistema (`system_settings`). */
export const DEFAULT_SYSTEM_SETTINGS: Record<string, unknown> = {
  max_tickets_per_sale: 5, // PENDIENTE: definir con el equipo
  qr_step_seconds: 30,
  topup_min: 1,
  topup_max: 2000,
  session_timeout_minutes_staff: 30,
  max_failed_logins: 5,
  lockout_minutes: 15, // bloqueo temporal del personal tras los intentos fallidos
  crossing_minutes: 10,
  max_trip_minutes: 60, // más de esto en tránsito dispara el aviso al admin (RF-076)
  max_boarding_minutes: { minutes: 20 }, // PENDIENTE: confirmar en campo con operación de muelles
};
