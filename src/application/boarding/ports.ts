import type { QrRejectReason } from "@/application/qr/verify-qr";
import type { ChangeAudit } from "@/application/shared/ports";
import type { FareCategory, VesselKind } from "@/domain/fares/fare";
import type { FareOption, PassengerDiscount } from "@/domain/fares/fare-strategy";
import type { VehicleSpace as VehicleSpaceKind } from "@/domain/fleet/vehicle-space";
import type { VehicleSpace } from "@/domain/boarding/boarding";
import type { NotificationDraft, PersonalNotification } from "@/domain/notifications/notification";
import type { Money } from "@/domain/shared/money";

/** QR ya verificado (firma TOTP y credencial vigente). */
export interface ScannedQr {
  userId: string;
  credentialId: string;
  timeStep: number;
  /** Vehículo elegido por el pasajero en su QR (sin firma TOTP; se valida en servidor). */
  vehicleId?: string;
}

/** Resultado de verificar el texto del QR (con motivo específico para el personal en taquilla). */
export type QrScanResult = ({ valid: true } & ScannedQr) | { valid: false; reason: QrRejectReason };

/** Verifica el texto del QR. Devuelve el motivo específico si no es válido. */
export interface QrScanVerifier {
  verify(raw: string): Promise<QrScanResult>;
}

/** La salida que está abordando en el muelle, ya bloqueada dentro de la transacción. */
export interface LockedDeparture {
  id: string;
  status: string;
  vesselKind: VesselKind;
  vesselName: string;
  destinationDockName: string;
  passengerCapacity: number;
  occupiedSeats: number;
  /** Números de lugar ocupados actualmente (`status = BOARDED`) en la salida. */
  activeSeats: number[];
}

/** Primera salida `QUEUED` de tipo `BOAT` con llegada confirmada en el mismo muelle. */
export interface LockedNextDeparture {
  id: string;
  status: string;
  vesselKind: VesselKind;
  vesselName: string;
  vesselCode: string;
  destinationDockName: string;
  passengerCapacity: number;
  occupiedSeats: number;
  arrivalConfirmedAt: Date | null;
  /** Números de lugar ocupados actualmente (`status = BOARDED`) en la salida. */
  activeSeats: number[];
}

/** Boletos activos del pasajero en una salida (propio y/o de acompañantes de sus ventas). */
export interface PassengerDepartureBoardings {
  /** Números de lugar activos, ordenados ascendentemente. */
  seats: number[];
  /** Cantidad total de boletos activos del pasajero en la salida. */
  activeTickets: number;
  /** true si el pasajero aún tiene su propio lugar activo (`passenger_id = passengerId`). */
  hasOwnSeat: boolean;
}

export interface BoardingPassenger {
  id: string;
  fullName: string;
  /** Pasajero con cuenta ACTIVA y sin borrar. */
  active: boolean;
  /** Último descuento del pasajero (la estrategia decide si sigue vigente). */
  discount: PassengerDiscount | null;
}

export interface BoardingVehicle {
  id: string;
  vehicleTypeId: number;
  vehicleTypeName: string;
  vehicleSpace: VehicleSpaceKind;
  plate: string | null;
  color?: string | null;
  description: string;
}

export interface TicketCodeGenerator {
  generate(): string;
}

export interface CompanionBoardingData {
  seatNumber: number;
  fareId: string;
  fareCategory: FareCategory;
  amount: Money;
  ticketCode: string;
}

export interface CreateBoardingData {
  departureId: string;
  passengerId: string;
  vehicleId: string | null;
  seatNumber: number;
  fareId: string;
  fareCategory: FareCategory;
  amount: Money;
  qrCredentialId: string;
  qrTimeStep: number;
  registeredById: string;
  deviceId: string;
  at: Date;
  companions?: CompanionBoardingData[];
  totalAmount?: Money;
  /** Si true, todos los boletos de esta venta son de acompañante (el pasajero ya tiene su lugar activo). */
  firstTicketAsCompanion?: boolean;
  /** Código único del primer boleto cuando `firstTicketAsCompanion` es true. */
  firstTicketCode?: string | null;
}

export interface CreatedBoarding {
  saleId: string;
  boardingId: string;
  balanceAfter: Money;
  companionBoardings?: Array<{
    boardingId: string;
    seatNumber: number;
    ticketCode: string;
    amount: Money;
  }>;
}

export interface CreateReservedBoardingData {
  departureId: string;
  vesselName: string;
  passengerId: string;
  originSaleId: string;
  tickets: CompanionBoardingData[];
  totalAmount: Money;
  registeredById: string;
  deviceId: string;
  at: Date;
}

export interface CreatedReservedBoarding {
  saleId: string;
  balanceAfter: Money;
  tickets: Array<{
    boardingId: string;
    seatNumber: number;
    ticketCode: string;
    amount: Money;
  }>;
}

export interface OccupySeatResult {
  /** La salida se llenó y se cerró. */
  departureClosed: boolean;
  /** Salida que pasó a abordar en su lugar (si había una en fila). */
  nextDepartureId: string | null;
}

export interface TicketOfficeTicketData {
  category: FareCategory;
  vehicleTypeId: number | null;
  seatNumber: number;
  fareId: string;
  amount: Money;
  ticketCode: string;
}

export interface CreatedTicketOfficeSale {
  saleId: string;
  tickets: Array<{ boardingId: string; seatNumber: number; ticketCode: string; amount: Money }>;
}

export interface LockedBoardingCancellation {
  boardingId: string;
  departureId: string;
  vesselKind: VesselKind;
  departureStatus: string;
  occupiedSeats: number;
  passengerCapacity: number;
  boardingStatus: string;
  passengerId: string | null;
  saleId: string;
  paymentMethod: "BALANCE" | "CASH";
  cashShiftId: string | null;
  seatNumber: number;
  vehicleTypeId: number | null;
  vehicleSpace: VehicleSpaceKind | null;
  amount: Money;
  fareCategory: FareCategory;
}

export interface TicketOfficeSaleAudit {
  userId: string;
  deviceId: string;
  action: string;
  details: Record<string, unknown>;
}

export type TicketOfficePreviewStore<Tx = unknown> = Pick<
  BoardingStore<Tx>,
  "run" | "lockBoardingDeparture" | "findBoardingDeparture" | "listFares" | "getVehicleSpace"
> & {
  getMaxTicketsPerSale(tx: Tx): Promise<number>;
};

export type TicketOfficeStore<Tx = unknown> = Pick<
  BoardingStore<Tx>,
  "run" | "lockBoardingDeparture" | "listFares" | "getVehicleSpace" | "occupySeat"
> & {
  getMaxTicketsPerSale(tx: Tx): Promise<number>;
  ensureOpenCashShift(
    tx: Tx,
    input: { adminId: string; deviceId: string; at: Date },
  ): Promise<string>;
  createTicketOfficeSale(
    tx: Tx,
    input: {
      departureId: string;
      registeredById: string;
      deviceId: string;
      cashShiftId: string;
      tickets: TicketOfficeTicketData[];
      total: Money;
      at: Date;
    },
    audit: TicketOfficeSaleAudit,
  ): Promise<CreatedTicketOfficeSale>;
};

export interface BoardingCancellationStore<Tx = unknown> {
  run<T>(work: (tx: Tx) => Promise<T>): Promise<T>;
  lockBoardingForCancellation(
    tx: Tx,
    dockId: string,
    boardingId: string,
  ): Promise<LockedBoardingCancellation | null>;
  cancelBoarding(
    tx: Tx,
    input: {
      boarding: LockedBoardingCancellation;
      adminId: string;
      deviceId: string;
      reason: string;
      refund: boolean;
      at: Date;
      notificationDraft?: NotificationDraft | null;
    },
  ): Promise<{ notifications: PersonalNotification[] }>;
}

export interface LockedPassengerSaleBoarding {
  id: string;
  /** Venta a la que pertenece este abordaje (puede haber varias del mismo pasajero en una salida). */
  saleId?: string;
  seatNumber: number;
  amountCents: number;
  fareCategory: FareCategory;
  status: string;
  vehicleSpace?: VehicleSpaceKind | null;
}

export interface LockedPassengerSale {
  saleId: string;
  departureId: string;
  vesselKind: VesselKind;
  departureStatus: string;
  occupiedSeats: number;
  boardings: LockedPassengerSaleBoarding[];
}

export interface PassengerCancellationStore<Tx = unknown> {
  run<T>(work: (tx: Tx) => Promise<T>): Promise<T>;
  lockSaleForPassengerCancellation(
    tx: Tx,
    saleId: string,
    passengerId: string,
  ): Promise<LockedPassengerSale | null>;
  cancelPassengerTickets(
    tx: Tx,
    input: {
      saleId: string;
      departureId: string;
      passengerId: string;
      tickets: LockedPassengerSaleBoarding[];
      refund: boolean;
      cancelReason: string;
      at: Date;
      notificationDraft: NotificationDraft;
    },
  ): Promise<{ notifications: PersonalNotification[] }>;
}

/**
 * Todo lo que el escaneo necesita de la base, DENTRO de una sola transacción (Unit of Work).
 * `Tx` es el contexto de la transacción (en Prisma, el `TransactionClient`).
 */
export interface BoardingStore<Tx = unknown> {
  /** Corre `work` en una transacción: si algo falla, no se aplica nada. */
  run<T>(work: (tx: Tx) => Promise<T>): Promise<T>;
  /** `SELECT … FOR UPDATE` de la salida en estado BOARDING del muelle (y tipo, si se indica). */
  lockBoardingDeparture(
    tx: Tx,
    dockId: string,
    vesselKind?: VesselKind,
  ): Promise<LockedDeparture | null>;
  /** Lectura sin bloqueo (`FOR UPDATE`) de la salida abordando, para vista previa de QR. */
  findBoardingDeparture?(
    tx: Tx,
    dockId: string,
    vesselKind?: VesselKind,
  ): Promise<LockedDeparture | null>;
  /** Lectura sin bloqueo de la primera lancha en fila con llegada confirmada (vista previa). */
  findNextConfirmedBoatDeparture?(tx: Tx, dockId: string): Promise<LockedNextDeparture | null>;
  /** `SELECT … FOR UPDATE` de la primera lancha en fila con llegada confirmada del muelle. */
  lockNextConfirmedBoatDeparture?(tx: Tx, dockId: string): Promise<LockedNextDeparture | null>;
  findPassenger(tx: Tx, userId: string): Promise<BoardingPassenger | null>;
  hasActiveBoarding(tx: Tx, departureId: string, passengerId: string): Promise<boolean>;
  /** Boletos activos del pasajero en la salida (propio y de acompañantes de sus ventas). */
  getPassengerDepartureBoardings(
    tx: Tx,
    departureId: string,
    passengerId: string,
    options?: { lock?: boolean },
  ): Promise<PassengerDepartureBoardings>;
  /** True si ya existe un abordaje registrado con esa credencial y paso de tiempo (QR de un solo uso). */
  hasUsedQrCode?(tx: Tx, qrCredentialId: string, qrTimeStep: number): Promise<boolean>;
  /** True si el pasajero ya tiene un abordaje con descuento (Estudiante/INAPAM) en un viaje en curso. */
  hasActiveDiscountedBoarding(
    tx: Tx,
    passengerId: string,
    options?: { lock?: boolean },
  ): Promise<boolean>;
  listPassengerVehicles(tx: Tx, ownerId: string): Promise<BoardingVehicle[]>;
  /** Vehículos con boleto activo (BOARDED) en la salida. */
  listBoardedVehicleIds(tx: Tx, departureId: string): Promise<string[]>;
  getVehicleSpace(
    tx: Tx,
    departureId: string,
    space: VehicleSpaceKind,
  ): Promise<VehicleSpace | null>;
  listFares(tx: Tx, vesselKind: VesselKind, at: Date): Promise<FareOption[]>;
  getBalance(tx: Tx, userId: string): Promise<Money | null>;
  /** Crea la venta (canal QR_BALANCE), cobra del saldo (FARE_CHARGE) y crea el/los abordajes. */
  createBoarding(tx: Tx, data: CreateBoardingData, audit: ChangeAudit): Promise<CreatedBoarding>;
  /** Crea la venta apartada en la siguiente lancha, cobra del saldo y registra bitácora. */
  createReservedBoarding?(
    tx: Tx,
    data: CreateReservedBoardingData,
    audit: ChangeAudit,
  ): Promise<CreatedReservedBoarding>;
  /** Incrementa `occupied_seats` de la salida apartada (`QUEUED` confirmada) con `updateMany` condicionado. */
  occupyReservedSeats?(
    tx: Tx,
    input: {
      departureId: string;
      seats: number;
      passengerCapacity: number;
    },
  ): Promise<void>;
  /** Ocupa los lugares (y el espacio del vehículo); si se llena, cierra y pasa la siguiente. */
  occupySeat(
    tx: Tx,
    input: {
      departureId: string;
      vehicleSpace: VehicleSpaceKind | null;
      seats?: number;
      closeWhenFull: boolean;
      at: Date;
    },
  ): Promise<OccupySeatResult>;
}

/** Subconjunto de solo lectura usado por `previewQrBoarding`. */
export type BoardingPreviewStore<Tx = unknown> = Pick<
  BoardingStore<Tx>,
  | "run"
  | "lockBoardingDeparture"
  | "findBoardingDeparture"
  | "findNextConfirmedBoatDeparture"
  | "findPassenger"
  | "hasActiveBoarding"
  | "getPassengerDepartureBoardings"
  | "hasUsedQrCode"
  | "hasActiveDiscountedBoarding"
  | "listPassengerVehicles"
  | "listBoardedVehicleIds"
  | "getVehicleSpace"
  | "listFares"
  | "getBalance"
>;
