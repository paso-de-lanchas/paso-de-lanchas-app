import type { AuditEntry } from "@/application/shared/ports";
import type { DepartureStatus } from "@/domain/departures/departure-state";
import type {
  AssessReopenBoardingInput,
  ReopenBoardingDecision,
} from "@/domain/departures/reopen-boarding";
import type { VehicleSpace } from "@/domain/fleet/vehicle-space";
import type { VesselKind } from "@/domain/fleet/vessel";
import type { PersonalNotification } from "@/domain/notifications/notification";
import type { MarkBoardingCancelledParams } from "./refund-boarding";
import type { RefundBoardingsSummary } from "./refund-boardings";

export interface DockSummary {
  id: string;
  code: string;
  name: string;
}

export interface EligibleVessel {
  id: string;
  code: string;
  name: string;
  kind: VesselKind;
  status: string;
  passengerCapacity: number;
  activeDriverId: string | null;
  vehicleCapacities: Array<{
    space: VehicleSpace;
    capacity: number;
  }>;
}

export interface DepartureVehicleCapacityRecord {
  space: VehicleSpace;
  capacity: number;
  occupied: number;
}

export interface DepartureRecord {
  id: string;
  vesselId: string;
  vesselKind: VesselKind;
  driverId: string | null;
  originDockId: string;
  destinationDockId: string;
  status: DepartureStatus;
  queuePosition: number | null;
  passengerCapacity: number;
  occupiedSeats: number;
  returnOfId?: string | null;
  cancelReason?: string | null;
  arrivalConfirmedAt: Date | null;
  arrivalConfirmedById: string | null;
  startRequestedAt: Date | null;
  startRequestedById: string | null;
  seatReleaseRequestedAt?: Date | null;
  seatReleaseRequestedById?: string | null;
  queueExitRequestedAt?: Date | null;
  queueExitRequestedById?: string | null;
  boardingStartedAt: Date | null;
  boardingClosedAt: Date | null;
  createdAt: Date;
  vehicleCapacities: DepartureVehicleCapacityRecord[];
}

export interface WaitlistEntryRecord {
  id: string;
  dockId: string;
  passengerId: string | null;
  label: string | null;
  status: "WAITING" | "BOARDED" | "REMOVED";
  priority: number;
  originBoardingId: string | null;
  boardingId: string | null;
  createdById: string;
  createdAt: Date;
}

export interface CreateDepartureData {
  vesselId: string;
  vesselKind: VesselKind;
  driverId: string | null;
  originDockId: string;
  destinationDockId: string;
  status: DepartureStatus;
  queuePosition: number | null;
  passengerCapacity: number;
  returnOfId?: string | null;
  arrivalConfirmedAt?: Date | null;
  arrivalConfirmedById?: string | null;
  boardingStartedAt: Date | null;
  vehicleCapacities: Array<{
    space: VehicleSpace;
    capacity: number;
  }>;
}

export interface CreateWaitlistEntryData {
  dockId: string;
  passengerId: string | null;
  label: string | null;
  createdById: string;
}

export interface DepartureBoardingItem {
  id: string;
  seatNumber: number;
  passengerName: string;
  passengerId: string | null;
  passengerPhoneMasked?: string | null;
  isTicketOffice: boolean;
  paymentMethod?: "BALANCE" | "CASH";
  fareCategory: string;
  amountCharged: string;
  ticketCode?: string | null;
  createdAt?: string;
  status: "BOARDED" | "CANCELLED" | "REASSIGNED";
  vehicleId: string | null;
  vehicleLabel: string | null;
  vehiclePlate: string | null;
  vehicleTypeName?: string | null;
  vehicleColor?: string | null;
}

export interface DepartureBoardingForCancel {
  id: string;
  departureId: string;
  saleId: string;
  saleChannel: "QR_BALANCE" | "TICKET_OFFICE";
  passengerId: string | null;
  seatNumber: number;
  amountCharged: string;
  status: "BOARDED" | "CANCELLED" | "REASSIGNED";
}

export interface RefundPassengerInput {
  passengerId: string;
  boardingId: string;
  saleId: string;
  departureId: string;
  amountPesos: string;
  reason: string;
  performedById: string;
}

export interface CashRefundRecordInput {
  boardingId: string;
  saleId: string;
  departureId: string | null;
  passengerId: string | null;
  seatNumber: number;
  amountPesos: string;
  reason: string;
  performedById: string;
}

export interface CreateNotificationInput {
  userId: string;
  type: string;
  title: string;
  body: string;
}

export interface DepartureUnitOfWork {
  run<T>(work: (tx: unknown) => Promise<T>): Promise<T>;
  lockDepartureForUpdate?(tx: unknown, departureId: string): Promise<DepartureRecord | null>;
  markDepartureCancelled(
    tx: unknown,
    params: {
      departureId: string;
      fromStatus: DepartureStatus;
      cancelReason: string;
    },
  ): Promise<DepartureRecord>;
  /**
   * Cancela cualquier otra salida no terminada (QUEUED, BOARDING, BOARDING_CLOSED)
   * de la misma embarcación en cualquier muelle y renumera las filas afectadas.
   */
  cancelOtherActiveDeparturesForVessel?(
    tx: unknown,
    params: {
      vesselId: string;
      excludeDepartureId: string;
      cancelReason: string;
      actorUserId?: string;
      actorDeviceId?: string | null;
      cancelledAt?: Date;
      onRefundSummary?: (summary: RefundBoardingsSummary) => void;
    },
  ): Promise<number>;
  listBoardingsForDeparture(
    tx: unknown,
    departureId: string,
  ): Promise<DepartureBoardingForCancel[]>;
  markBoardingCancelled(tx: unknown, params: MarkBoardingCancelledParams): Promise<void>;
  creditWalletRefund(tx: unknown, input: RefundPassengerInput): Promise<void>;
  recordCashRefund(tx: unknown, input: CashRefundRecordInput): Promise<void>;
  createNotification(tx: unknown, input: CreateNotificationInput): Promise<boolean>;
  markDepartureFinished(
    tx: unknown,
    params: { departureId: string; finishedAt: Date; actorUserId: string },
  ): Promise<DepartureRecord>;
  createReturnQueuedDeparture(tx: unknown, data: CreateDepartureData): Promise<DepartureRecord>;
  /** Bloquea el muelle (FOR UPDATE) y devuelve el estado de su fila para ese tipo en la misma transacción. */
  lockDockQueue(
    tx: unknown,
    dockId: string,
    vesselKind?: VesselKind,
  ): Promise<{ hasBoarding: boolean; queuedCount: number; maxQueuePosition: number }>;
  /** Pasa a abordar la primera confirmada de la fila del muelle y tipo y recorre las demás; null si no hay. */
  startQueueHead(
    tx: unknown,
    dockId: string,
    startedAt: Date,
    vesselKind?: VesselKind,
  ): Promise<DepartureRecord | null>;
  /** Escribe la bitácora con la misma transacción. */
  recordAudit(tx: unknown, entry: AuditEntry): Promise<void>;
}

export interface ReopenBoardingResult {
  reopened: DepartureRecord;
  demoted: DepartureRecord | null;
  demotedVesselCode: string | null;
}

export interface ConfirmQueueExitResult {
  departure: DepartureRecord;
  cancelledBoardingsCount: number;
  refundedBalanceCount: number;
  totalRefundedBalance: string;
  notifications: PersonalNotification[];
}

export interface DepartureRepository {
  findDockById(dockId: string): Promise<DockSummary | null>;
  listDocks(): Promise<DockSummary[]>;
  findEligibleVessel(vesselId: string): Promise<EligibleVessel | null>;
  listEligibleVessels(): Promise<EligibleVessel[]>;
  isDriverAssignedToVessel?(driverId: string, vesselId: string): Promise<boolean>;
  isDriverUsingVessel?(driverId: string, vesselId: string): Promise<boolean>;
  listDeparturesByDock(dockId: string): Promise<DepartureRecord[]>;
  findActiveDepartureByVessel(vesselId: string): Promise<DepartureRecord | null>;
  findDepartureById(departureId: string): Promise<DepartureRecord | null>;
  findActiveBoardingByDock(
    dockId: string,
    vesselKind?: VesselKind,
  ): Promise<DepartureRecord | null>;
  createDeparture(data: CreateDepartureData): Promise<DepartureRecord>;
  enqueueDepartureInTx(params: {
    vesselId: string;
    vesselKind: VesselKind;
    driverId: string | null;
    originDockId: string;
    destinationDockId: string;
    passengerCapacity: number;
    vehicleCapacities: Array<{ space: VehicleSpace; capacity: number }>;
    startedAt: Date;
    confirmedById: string;
  }): Promise<DepartureRecord>;
  declareDriverDockInTx?(params: {
    driverId: string;
    vesselId: string;
    vesselKind: VesselKind;
    dockId: string;
    destinationDockId: string;
    passengerCapacity: number;
    vehicleCapacities: Array<{ space: VehicleSpace; capacity: number }>;
    declaredAt: Date;
  }): Promise<{ departure: DepartureRecord; cancelledPreviousId: string | null }>;
  confirmArrivalInTx?(params: {
    departureId: string;
    dockId: string;
    actorUserId: string;
    confirmedAt: Date;
  }): Promise<{ departure: DepartureRecord; openedBoarding: boolean }>;
  rejectArrivalInTx?(params: {
    departureId: string;
    dockId: string;
    actorUserId: string;
    reason: string;
    rejectedAt: Date;
  }): Promise<DepartureRecord>;
  startNextBoardingInTx(params: {
    dockId: string;
    vesselKind: VesselKind;
    startedAt: Date;
    pickNext: (queued: DepartureRecord[]) => DepartureRecord | null;
    reorderRemaining: (
      remaining: DepartureRecord[],
    ) => Array<{ id: string; queuePosition: number }>;
  }): Promise<DepartureRecord | null>;
  reopenBoardingInTx?(params: {
    departureId: string;
    dockId: string;
    actorUserId: string;
    reopenedAt: Date;
    assess: (input: AssessReopenBoardingInput) => ReopenBoardingDecision;
    confirmSeatRelease?: boolean;
  }): Promise<ReopenBoardingResult>;
  rejectSeatReleaseInTx?(params: {
    departureId: string;
    dockId: string;
    actorUserId: string;
    reason: string;
    rejectedAt: Date;
  }): Promise<DepartureRecord>;
  confirmQueueExitInTx?(params: {
    departureId: string;
    dockId: string;
    actorUserId: string;
    actorDeviceId?: string | null;
    confirmedAt: Date;
  }): Promise<ConfirmQueueExitResult>;
  rejectQueueExitInTx?(params: {
    departureId: string;
    dockId: string;
    actorUserId: string;
    reason: string;
    rejectedAt: Date;
  }): Promise<DepartureRecord>;
  updateDepartureStatus(params: {
    departureId: string;
    fromStatus: DepartureStatus;
    toStatus: DepartureStatus;
    queuePosition: number | null;
    boardingStartedAt?: Date | null;
    boardingClosedAt?: Date | null;
  }): Promise<DepartureRecord>;
  applyQueuePositions(
    dockId: string,
    positions: Array<{ id: string; queuePosition: number }>,
  ): Promise<void>;
  listWaitlistByDock(dockId: string): Promise<WaitlistEntryRecord[]>;
  createWaitlistEntry(data: CreateWaitlistEntryData): Promise<WaitlistEntryRecord>;
  listBoardingsByDepartureId?(departureId: string): Promise<DepartureBoardingItem[]>;
  unitOfWork: DepartureUnitOfWork;
}
