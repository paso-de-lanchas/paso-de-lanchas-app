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

/** Confirmación que el pasajero ve en su celular (RF-051). */
export interface PassengerBoardingView {
  boardingId: string;
  seatNumber: number;
  /** Cantidad de boletos activos en la misma venta (1 si viajó solo). */
  ticketCount?: number;
  /** Lugares activos de la misma venta, ordenados (p. ej. [12, 13, 14]). */
  seats?: number[];
  /** Total cobrado por los boletos activos de la venta en centavos. */
  totalCents?: number;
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
}
