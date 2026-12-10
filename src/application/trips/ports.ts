import type { DepartureStatus } from "@/domain/departures/departure-state";
import type { VehicleSpace } from "@/domain/fleet/vehicle-space";
import type { VesselKind, VesselStatus } from "@/domain/fleet/vessel";
import type { ChangeAudit } from "@/application/shared/ports";

export interface TripDeparture {
  id: string;
  vesselId: string;
  vesselKind?: VesselKind;
  driverId: string | null;
  originDockId: string;
  destinationDockId: string;
  status: DepartureStatus;
  occupiedSeats: number;
  passengerCapacity: number;
  arrivalConfirmedAt?: Date | null;
  startRequestedAt: Date | null;
  startRequestedById: string | null;
  seatReleaseRequestedAt?: Date | null;
  seatReleaseRequestedById?: string | null;
  queueExitRequestedAt?: Date | null;
  queueExitRequestedById?: string | null;
  departedAt: Date | null;
  arrivedAt: Date | null;
}

export interface TripRepository {
  findDeparture(departureId: string): Promise<TripDeparture | null>;
  /** true si el chofer tiene una asignación activa (unassigned_at nulo) a esa embarcación. */
  isDriverAssignedToVessel(driverId: string, vesselId: string): Promise<boolean>;
  /** true si el chofer tiene actualmente en uso (active_since no nulo) esa embarcación. */
  isDriverUsingVessel?(driverId: string, vesselId: string): Promise<boolean>;
  /**
   * En UNA transacción: registra la solicitud de salida del chofer (`start_requested_at/by`)
   * sobre una salida `BOARDING` o `BOARDING_CLOSED` sin solicitud previa, y guarda bitácora.
   */
  requestTripStartInTx?(params: {
    departureId: string;
    requestedAt: Date;
    requestedById: string;
    audit: ChangeAudit;
  }): Promise<TripDeparture>;
  /**
   * En UNA transacción: limpia la solicitud de salida (por cancelación del chofer o rechazo del admin)
   * y guarda la bitácora.
   */
  clearTripStartRequestInTx?(params: {
    departureId: string;
    audit: ChangeAudit;
  }): Promise<TripDeparture>;
  /**
   * En UNA transacción: registra el aviso de asiento libre del chofer (`seat_release_requested_at/by`)
   * sobre una lancha en `BOARDING_CLOSED` con lugares libres, y guarda bitácora.
   */
  requestSeatReleaseInTx?(params: {
    departureId: string;
    requestedAt: Date;
    requestedById: string;
    audit: ChangeAudit;
  }): Promise<TripDeparture>;
  /**
   * En UNA transacción: limpia el aviso de asiento libre del chofer y guarda la bitácora.
   */
  clearSeatReleaseRequestInTx?(params: {
    departureId: string;
    audit: ChangeAudit;
  }): Promise<TripDeparture>;
  /**
   * En UNA transacción: registra la solicitud del chofer para salir de una fila confirmada
   * (`queue_exit_requested_at/by`) y guarda la bitácora.
   */
  requestQueueExitInTx?(params: {
    departureId: string;
    requestedAt: Date;
    requestedById: string;
    audit: ChangeAudit;
  }): Promise<TripDeparture>;
  /**
   * En UNA transacción: limpia la solicitud de salir de la fila del chofer y guarda la bitácora.
   */
  clearQueueExitRequestInTx?(params: {
    departureId: string;
    audit: ChangeAudit;
  }): Promise<TripDeparture>;
  /**
   * En UNA transacción: pasa la salida a IN_TRANSIT (cerrando el abordaje si seguía abierto)
   * solo si todavía está en `fromStatus` y tiene `start_requested_at` no nulo, y guarda la bitácora.
   * Lanza DomainError si otro cambio se adelantó o si el chofer ya tiene un viaje en tránsito.
   */
  startTripInTx(params: {
    departureId: string;
    fromStatus: DepartureStatus;
    closedBoardingAt: Date | null;
    departedAt: Date;
    startedById: string;
    audit: ChangeAudit;
  }): Promise<TripDeparture>;
}

export interface DriverVesselVehicleSpace {
  space: VehicleSpace;
  label: string;
  capacity: number;
  occupied: number;
}

export interface DriverVesselDeparture {
  id: string;
  status: DepartureStatus;
  queuePosition: number | null;
  queueTotal?: number | null;
  originDockId?: string;
  originDockCode: string;
  originDockName: string;
  destinationDockId?: string;
  destinationDockCode: string;
  destinationDockName: string;
  occupiedSeats: number;
  passengerCapacity: number;
  arrivalConfirmedAt: Date | null;
  startRequestedAt: Date | null;
  lastStartRejectionReason?: string | null;
  seatReleaseRequestedAt?: Date | null;
  lastSeatReleaseRejectionReason?: string | null;
  queueExitRequestedAt?: Date | null;
  lastQueueExitRejectionReason?: string | null;
  departedAt: Date | null;
  vehicleCapacities: DriverVesselVehicleSpace[];
}

export interface DriverVesselLastCancelledDeparture {
  originDockName: string;
  cancelReason: string;
}

export interface DriverVessel {
  vesselId: string;
  code: string;
  name: string;
  kind: VesselKind;
  color: string | null;
  passengerCapacity: number;
  status: VesselStatus;
  /** true si el chofer tiene marcada esta embarcación "en uso". */
  inUseByMe?: boolean;
  /** Nombre completo del otro chofer que la está usando actualmente, o null. */
  inUseByOtherName?: string | null;
  /** La salida activa (en fila, abordando, cerrada o en tránsito). La base permite una por embarcación. */
  departure: DriverVesselDeparture | null;
  /** Si la última salida de la embarcación fue cancelada y no ha declarado muelle desde entonces. */
  lastCancelledDeparture?: DriverVesselLastCancelledDeparture | null;
}

export interface DriverVesselUsageResult {
  vesselId: string | null;
  previousVesselId: string | null;
  cancelledDepartureId: string | null;
}

export interface DriverCurrentActiveDeparture {
  id: string;
  vesselId: string;
  status: DepartureStatus;
  arrivalConfirmedAt: Date | null;
  originDockName: string;
}

export interface DriverVesselUsageRepository {
  findCurrentActiveDeparture?(driverId: string): Promise<DriverCurrentActiveDeparture | null>;
  useVesselInTx(params: {
    driverId: string;
    vesselId: string;
    at: Date;
  }): Promise<DriverVesselUsageResult>;
  releaseVesselInTx(params: { driverId: string; at: Date }): Promise<DriverVesselUsageResult>;
}

export interface DriverVesselsReader {
  listVesselsOfDriver(driverId: string): Promise<DriverVessel[]>;
}

export interface DriverTodayTrip {
  id: string;
  vesselCode: string;
  vesselName: string;
  vesselKind: VesselKind;
  originDockName: string;
  destinationDockName: string;
  occupiedSeats: number;
  passengerCapacity: number;
  departedAt: Date;
  arrivedAt: Date;
}

export interface DriverTodayTripsReader {
  /** Viajes finalizados del chofer en el rango [from, to) (hora de México). */
  listFinishedTripsByDriverInRange(
    driverId: string,
    from: Date,
    to: Date,
  ): Promise<DriverTodayTrip[]>;
}

export interface LocationRow {
  latitude: number;
  longitude: number;
  accuracyM?: number;
  speedKmh?: number;
  heading?: number;
  recordedAt: Date;
}

export interface LocationStore {
  countPoints(departureId: string): Promise<number>;
  insertPoints(departureId: string, points: LocationRow[]): Promise<number>;
}

export interface DockTrip {
  id: string;
  vesselCode: string;
  vesselName: string;
  vesselKind: VesselKind;
  status: DepartureStatus;
  originDockName: string;
  destinationDockName: string;
  occupiedSeats: number;
  passengerCapacity: number;
  startRequestedAt?: Date | null;
  departedAt: Date | null;
}

export interface DockTripsReader {
  /** Salidas del muelle de origen que están abordando, cerradas o en tránsito. */
  listActiveTripsByDock(dockId: string): Promise<DockTrip[]>;
}

export interface QueueReturnInput {
  departureId: string;
  actorUserId: string;
  actorDockId: string;
}

export interface QueueReturnResult {
  finishedDeparture: { id: string };
  returnDeparture: { id: string; queuePosition: number | null };
}

/** Cierra el viaje y encola la salida de regreso en una sola transacción (módulo de Pamela, #46). */
export type QueueReturnDeparture = (input: QueueReturnInput) => Promise<QueueReturnResult>;
