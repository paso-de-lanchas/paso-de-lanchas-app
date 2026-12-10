import type { PassengerDepartureStatus } from "@/domain/boarding/passenger-trip-status";
import type { FareCategory, VesselKind } from "@/domain/fares/fare";
import type { VehicleSpace } from "@/domain/fleet/vehicle-space";

/** Lo que el admin ve arriba del escáner: la embarcación que aborda en su muelle. */
export interface DockBoardingSummary {
  departureId: string;
  vesselName: string;
  vesselKind: VesselKind;
  destinationDockName: string;
  passengerCapacity: number;
  occupiedSeats: number;
  vehicleSpaces: Array<{ space: VehicleSpace; label: string; capacity: number; occupied: number }>;
}

/** Boleto individual activo de una compra, usado para previsualizar cancelación en el cliente. */
export interface PassengerTripTicket {
  amountCents: number;
  seatNumber: number;
  fareCategory: FareCategory;
  vehicleLabel?: string | null;
}

/** Viaje activo del pasajero agrupado por salida (puede tener varias ventas en la misma salida). */
export interface PassengerTripSummary {
  saleId: string;
  departureId: string;
  vesselName: string;
  vesselCode?: string;
  vesselKind: VesselKind;
  originDockName: string;
  destinationDockName: string;
  departureStatus: "QUEUED" | "BOARDING" | "BOARDING_CLOSED" | "IN_TRANSIT";
  seats: number[];
  ticketCount: number;
  totalCents: number;
  boardedAt: string;
  tickets: PassengerTripTicket[];
  cancellation: {
    allowed: boolean;
    refund: boolean;
  };
}

/** Confirmación que el pasajero ve en su celular (RF-051). */
export interface PassengerBoardingView {
  boardingId: string;
  /** Identificador de la venta (cuando es compra con QR del pasajero). */
  saleId?: string;
  seatNumber: number;
  /** Cantidad de boletos activos del pasajero en la salida (1 si viajó solo). */
  ticketCount?: number;
  /** Lugares activos del pasajero en la salida, ordenados (p. ej. [3, 4, 12, 13]). */
  seats?: number[];
  /** Total cobrado por los boletos activos del pasajero en la salida, en centavos. */
  totalCents?: number;
  /** Boletos activos del pasajero en la salida para calcular el reembolso al cancelar desde la app. */
  tickets?: PassengerTripTicket[];
  vesselName: string;
  vesselKind: VesselKind;
  vesselColor: string | null;
  passengerCapacity: number;
  occupiedSeats: number;
  originDockName: string;
  destinationDockName: string;
  driverFirstName: string | null;
  fareCategory: FareCategory;
  discountAlreadyInUse?: boolean;
  amountCents: number;
  balanceAfterCents: number | null;
  departureStatus: PassengerDepartureStatus;
  boardedAt: string;
  departedAt: string | null;
  arrivedAt: string | null;
  durationMinutes: number | null;
  vehiclePlate: string | null;
  vehicleTypeName: string | null;
  vehicleColor: string | null;
  vehicleBrand?: string | null;
  vehicleModel?: string | null;
  estimatedDepartureMinutes: number | null;
  estimatedDepartureLabel: string | null;
}

export interface BoardingQueries {
  findDockBoarding(dockId: string, vesselKind?: VesselKind): Promise<DockBoardingSummary | null>;
  /** Abordaje vigente del pasajero (salida que aún no termina), o null. */
  findCurrentPassengerBoarding(passengerId: string): Promise<PassengerBoardingView | null>;
  /** Todos los viajes en curso del pasajero (agrupados por salida con boletos BOARDED). */
  findActivePassengerTrips(passengerId: string): Promise<PassengerTripSummary[]>;
}
