import { beforeEach, describe, expect, it } from "vitest";

import type { QrRejectReason } from "@/application/qr/verify-qr";
import type { AuditEntry, ChangeAudit } from "@/application/shared/ports";
import { InputError } from "@/application/shared/input-error";
import { BoardingError, qrRejectMessage } from "@/domain/boarding/boarding";
import type { FareOption } from "@/domain/fares/fare-strategy";
import type { VehicleSpace } from "@/domain/fleet/vehicle-space";
import { buildQrPayload } from "@/domain/qr/qr-payload";
import { DomainError } from "@/domain/shared/domain-error";
import { Money } from "@/domain/shared/money";
import { Prisma } from "@/generated/prisma/client";
import { toBoardingError } from "@/infrastructure/boarding/prisma-boarding-store";

import { createBoardWithQr, type BoardingActor } from "./board-with-qr";
import { createPreviewQrBoarding } from "./preview-qr-boarding";
import type {
  BoardingPassenger,
  BoardingStore,
  BoardingVehicle,
  CreateBoardingData,
  CreateReservedBoardingData,
  LockedDeparture,
  LockedNextDeparture,
  QrScanResult,
  QrScanVerifier,
  ScannedQr,
} from "./ports";

const NOW = new Date("2026-11-27T18:00:00.000Z");
const ADMIN: BoardingActor = { adminId: "admin-1", dockId: "dock-coa", deviceId: "device-1" };
const CAR_ID = "11111111-1111-4111-8111-111111111111";
const MOTO_ID = "22222222-2222-4222-8222-222222222222";

interface StoredBoarding {
  id: string;
  saleId: string;
  departureId: string;
  passengerId: string | null;
  vehicleId: string | null;
  seatNumber: number;
  fareId: string;
  fareCategory: CreateBoardingData["fareCategory"];
  amount: Money;
  qrCredentialId: string | null;
  qrTimeStep: number | null;
  ticketCode: string | null;
  registeredById: string;
  deviceId: string;
  status: "BOARDED" | "CANCELLED";
}

interface State {
  departure: (LockedDeparture & { dockId: string }) | null;
  nextDeparture?: (LockedNextDeparture & { dockId: string }) | null;
  passengers: Map<string, BoardingPassenger>;
  balances: Map<string, number>;
  vehicles: Map<string, BoardingVehicle[]>;
  vehicleSpace: Map<VehicleSpace, { capacity: number; occupied: number }>;
  boardings: StoredBoarding[];
  sales: Array<{ id: string; passengerId: string; ticketCount: number; totalCents: number }>;
  activeDiscountedPassengerIds?: Set<string>;
  fares: FareOption[];
  closed: boolean;
  audits: ChangeAudit[];
}

function fare(overrides: Partial<FareOption>): FareOption {
  return {
    id: "fare-general",
    vesselKind: "BOAT",
    category: "GENERAL",
    vehicleTypeId: null,
    amount: Money.fromPesos("10.00"),
    validFrom: new Date("2026-11-01T00:00:00.000Z"),
    validTo: null,
    ...overrides,
  };
}

/** Base en memoria con transacciones de verdad: si `work` falla, se restaura todo. */
class InMemoryBoardingStore implements BoardingStore<"tx"> {
  state: State;
  failOn: "occupySeat" | "createBoarding" | null = null;
  concurrentFailures = 0;
  runs = 0;

  constructor(state: State) {
    this.state = state;
  }

  private snapshot(): State {
    return {
      ...this.state,
      departure: this.state.departure
        ? { ...this.state.departure, activeSeats: [...this.state.departure.activeSeats] }
        : null,
      nextDeparture: this.state.nextDeparture
        ? { ...this.state.nextDeparture, activeSeats: [...this.state.nextDeparture.activeSeats] }
        : null,
      balances: new Map(this.state.balances),
      vehicleSpace: new Map([...this.state.vehicleSpace].map(([k, v]) => [k, { ...v }])),
      boardings: [...this.state.boardings],
      sales: [...this.state.sales],
      audits: [...this.state.audits],
    };
  }

  async run<T>(work: (tx: "tx") => Promise<T>): Promise<T> {
    this.runs++;
    const before = this.snapshot();
    try {
      if (this.concurrentFailures > 0) {
        this.concurrentFailures--;
        throw new DomainError("CONCURRENT_UPDATE", "El saldo cambió.");
      }
      return await work("tx");
    } catch (error) {
      this.state = before;
      throw error;
    }
  }

  async lockBoardingDeparture(_tx: "tx", dockId: string) {
    const d = this.state.departure;
    return d && d.dockId === dockId && d.status === "BOARDING"
      ? { ...d, activeSeats: [...d.activeSeats] }
      : null;
  }

  async findBoardingDeparture(_tx: "tx", dockId: string) {
    const d = this.state.departure;
    return d && d.dockId === dockId && d.status === "BOARDING"
      ? { ...d, activeSeats: [...d.activeSeats] }
      : null;
  }

  async findNextConfirmedBoatDeparture(_tx: "tx", dockId: string) {
    const n = this.state.nextDeparture ?? null;
    if (
      !n ||
      n.dockId !== dockId ||
      n.vesselKind !== "BOAT" ||
      n.status !== "QUEUED" ||
      n.arrivalConfirmedAt === null
    ) {
      return null;
    }
    return { ...n, activeSeats: [...n.activeSeats] };
  }

  async lockNextConfirmedBoatDeparture(_tx: "tx", dockId: string) {
    return this.findNextConfirmedBoatDeparture(_tx, dockId);
  }

  async findPassenger(_tx: "tx", userId: string) {
    return this.state.passengers.get(userId) ?? null;
  }

  async hasActiveBoarding(_tx: "tx", departureId: string, passengerId: string) {
    return this.state.boardings.some(
      (b) =>
        b.departureId === departureId && b.passengerId === passengerId && b.status === "BOARDED",
    );
  }

  async getPassengerDepartureBoardings(_tx: "tx", departureId: string, passengerId: string) {
    const saleOwner = new Map(this.state.sales.map((s) => [s.id, s.passengerId]));
    const matching = this.state.boardings
      .filter(
        (b) =>
          b.departureId === departureId &&
          b.status === "BOARDED" &&
          (b.passengerId === passengerId || saleOwner.get(b.saleId) === passengerId),
      )
      .sort((a, b) => a.seatNumber - b.seatNumber);
    return {
      seats: matching.map((b) => b.seatNumber),
      activeTickets: matching.length,
      hasOwnSeat: matching.some((b) => b.passengerId === passengerId),
    };
  }

  async hasUsedQrCode(_tx: "tx", qrCredentialId: string, qrTimeStep: number) {
    return this.state.boardings.some(
      (b) => b.qrCredentialId === qrCredentialId && b.qrTimeStep === qrTimeStep,
    );
  }

  async hasActiveDiscountedBoarding(_tx: "tx", passengerId: string) {
    if (this.state.activeDiscountedPassengerIds?.has(passengerId)) return true;
    return this.state.boardings.some(
      (b) =>
        b.passengerId === passengerId &&
        b.status !== "CANCELLED" &&
        (b.fareCategory === "STUDENT" || b.fareCategory === "INAPAM"),
    );
  }

  async listPassengerVehicles(_tx: "tx", ownerId: string) {
    return this.state.vehicles.get(ownerId) ?? [];
  }

  async listBoardedVehicleIds(_tx: "tx", departureId: string) {
    return this.state.boardings
      .filter(
        (b) => b.departureId === departureId && b.status === "BOARDED" && b.vehicleId !== null,
      )
      .map((b) => b.vehicleId!);
  }

  async getVehicleSpace(_tx: "tx", _departureId: string, space: VehicleSpace) {
    return this.state.vehicleSpace.get(space) ?? null;
  }

  async listFares() {
    return this.state.fares;
  }

  async getBalance(_tx: "tx", userId: string) {
    const cents = this.state.balances.get(userId);
    return cents === undefined ? null : Money.fromCents(cents);
  }

  async createBoarding(_tx: "tx", data: CreateBoardingData, audit: ChangeAudit) {
    if (this.failOn === "createBoarding") throw new Error("falla simulada");
    const companions = data.companions ?? [];
    const total = data.totalAmount ?? data.amount;
    const balance = this.state.balances.get(data.passengerId)! - total.cents;
    this.state.balances.set(data.passengerId, balance);
    const saleId = `sale-${this.state.sales.length + 1}`;
    this.state.sales.push({
      id: saleId,
      passengerId: data.passengerId,
      ticketCount: 1 + companions.length,
      totalCents: total.cents,
    });
    const id = `boarding-${this.state.boardings.length + 1}`;
    this.state.boardings.push({
      id,
      saleId,
      departureId: data.departureId,
      passengerId: data.firstTicketAsCompanion ? null : data.passengerId,
      vehicleId: data.vehicleId,
      seatNumber: data.seatNumber,
      fareId: data.fareId,
      fareCategory: data.fareCategory,
      amount: data.amount,
      qrCredentialId: data.qrCredentialId,
      qrTimeStep: data.qrTimeStep,
      ticketCode: data.firstTicketAsCompanion ? (data.firstTicketCode ?? null) : null,
      registeredById: data.registeredById,
      deviceId: data.deviceId,
      status: "BOARDED",
    });
    if (this.state.departure && this.state.departure.id === data.departureId) {
      this.state.departure.activeSeats.push(data.seatNumber);
    }
    const companionBoardings: Array<{
      boardingId: string;
      seatNumber: number;
      ticketCode: string;
      amount: Money;
    }> = [];
    for (const c of companions) {
      const cid = `boarding-${this.state.boardings.length + 1}`;
      this.state.boardings.push({
        id: cid,
        saleId,
        departureId: data.departureId,
        passengerId: null,
        vehicleId: null,
        seatNumber: c.seatNumber,
        fareId: c.fareId,
        fareCategory: c.fareCategory,
        amount: c.amount,
        qrCredentialId: null,
        qrTimeStep: null,
        ticketCode: c.ticketCode,
        registeredById: data.registeredById,
        deviceId: data.deviceId,
        status: "BOARDED",
      });
      companionBoardings.push({
        boardingId: cid,
        seatNumber: c.seatNumber,
        ticketCode: c.ticketCode,
        amount: c.amount,
      });
      if (this.state.departure && this.state.departure.id === data.departureId) {
        this.state.departure.activeSeats.push(c.seatNumber);
      }
    }
    this.state.audits.push(audit);
    return {
      saleId,
      boardingId: id,
      balanceAfter: Money.fromCents(balance),
      companionBoardings,
    };
  }

  async createReservedBoarding(_tx: "tx", data: CreateReservedBoardingData, audit: ChangeAudit) {
    const balance = this.state.balances.get(data.passengerId)! - data.totalAmount.cents;
    this.state.balances.set(data.passengerId, balance);
    const saleId = `sale-${this.state.sales.length + 1}`;
    this.state.sales.push({
      id: saleId,
      passengerId: data.passengerId,
      ticketCount: data.tickets.length,
      totalCents: data.totalAmount.cents,
    });
    const tickets: Array<{
      boardingId: string;
      seatNumber: number;
      ticketCode: string;
      amount: Money;
    }> = [];
    for (const t of data.tickets) {
      const bid = `boarding-${this.state.boardings.length + 1}`;
      this.state.boardings.push({
        id: bid,
        saleId,
        departureId: data.departureId,
        passengerId: null,
        vehicleId: null,
        seatNumber: t.seatNumber,
        fareId: t.fareId,
        fareCategory: t.fareCategory,
        amount: t.amount,
        qrCredentialId: null,
        qrTimeStep: null,
        ticketCode: t.ticketCode,
        registeredById: data.registeredById,
        deviceId: data.deviceId,
        status: "BOARDED",
      });
      tickets.push({
        boardingId: bid,
        seatNumber: t.seatNumber,
        ticketCode: t.ticketCode,
        amount: t.amount,
      });
      if (this.state.nextDeparture && this.state.nextDeparture.id === data.departureId) {
        this.state.nextDeparture.activeSeats.push(t.seatNumber);
      }
    }
    this.state.audits.push({
      ...audit,
      details: { ...audit.details, saleId, originSaleId: data.originSaleId },
    });
    return {
      saleId,
      balanceAfter: Money.fromCents(balance),
      tickets,
    };
  }

  async occupyReservedSeats(
    _tx: "tx",
    input: { departureId: string; seats: number; passengerCapacity: number },
  ) {
    const n = this.state.nextDeparture;
    if (
      !n ||
      n.id !== input.departureId ||
      n.status !== "QUEUED" ||
      n.arrivalConfirmedAt === null ||
      n.occupiedSeats + input.seats > input.passengerCapacity
    ) {
      throw new BoardingError("NOT_ENOUGH_SEATS", "No hay cupo suficiente en la siguiente lancha.");
    }
    n.occupiedSeats += input.seats;
  }

  async occupySeat(
    _tx: "tx",
    input: { vehicleSpace: VehicleSpace | null; seats?: number; closeWhenFull: boolean },
  ) {
    if (this.failOn === "occupySeat") throw new Error("falla simulada");
    const seats = input.seats ?? 1;
    const d = this.state.departure!;
    d.occupiedSeats += seats;
    if (input.vehicleSpace !== null) {
      this.state.vehicleSpace.get(input.vehicleSpace)!.occupied += 1;
    }
    if (input.closeWhenFull) {
      d.status = "BOARDING_CLOSED";
      this.state.closed = true;
    }
    return { departureClosed: input.closeWhenFull, nextDepartureId: null };
  }
}

class FakeVerifier implements QrScanVerifier {
  constructor(
    private readonly codes: Map<string, ScannedQr>,
    private readonly rejections: Map<string, QrRejectReason> = new Map(),
  ) {}
  async verify(raw: string): Promise<QrScanResult> {
    const found = this.codes.get(raw);
    if (found) return { valid: true, ...found };
    return { valid: false, reason: this.rejections.get(raw) ?? "TAMPERED" };
  }
}

let store: InMemoryBoardingStore;
let rejectedAudits: AuditEntry[];
let board: ReturnType<typeof createBoardWithQr<"tx">>;
let preview: ReturnType<typeof createPreviewQrBoarding<"tx">>;
let ticketCodeSeq = 0;
const fakeTicketCodes = {
  generate: () => `TKT-${String(++ticketCodeSeq).padStart(4, "0")}`,
};

const ana: BoardingPassenger = { id: "ana", fullName: "Ana Pérez", active: true, discount: null };
const qrAna: ScannedQr = { userId: "ana", credentialId: "cred-ana", timeStep: 100 };

function setup(overrides: Partial<State> = {}) {
  ticketCodeSeq = 0;
  store = new InMemoryBoardingStore({
    departure: {
      id: "dep-1",
      dockId: "dock-coa",
      status: "BOARDING",
      vesselKind: "BOAT",
      vesselName: "Lancha 1",
      destinationDockName: "Villa Allende",
      passengerCapacity: 3,
      occupiedSeats: 0,
      activeSeats: [],
    },
    passengers: new Map([["ana", ana]]),
    balances: new Map([["ana", 10_000]]),
    vehicles: new Map(),
    vehicleSpace: new Map(),
    boardings: [],
    sales: [],
    fares: [
      fare({}),
      fare({ id: "fare-student", category: "STUDENT", amount: Money.fromPesos("5.00") }),
      fare({ id: "fare-inapam", category: "INAPAM", amount: Money.fromPesos("6.00") }),
    ],
    closed: false,
    audits: [],
    ...overrides,
  });
  rejectedAudits = [];
  const verifier = new FakeVerifier(new Map([["QR-ANA", qrAna]]));
  const auditLogger = { log: async (entry: AuditEntry) => void rejectedAudits.push(entry) };
  board = createBoardWithQr<"tx">({
    verifier,
    store,
    auditLogger,
    ticketCodes: fakeTicketCodes,
    clock: { now: () => NOW },
  });
  preview = createPreviewQrBoarding<"tx">({
    verifier,
    store,
    auditLogger,
    clock: { now: () => NOW },
  });
}

async function errorOf(promise: Promise<unknown>): Promise<BoardingError> {
  try {
    await promise;
  } catch (error) {
    return error as BoardingError;
  }
  throw new Error("se esperaba un error");
}

describe("escanear el QR: cobro y lugar en una sola transacción", () => {
  beforeEach(() => setup());

  it("cobra la tarifa general, asigna el lugar 1 y confirma al admin", async () => {
    const result = await board({ qr: "QR-ANA" }, ADMIN);

    expect(result).toMatchObject({
      passengerName: "Ana Pérez",
      vesselName: "Lancha 1",
      destinationDockName: "Villa Allende",
      seatNumber: 1,
      fareCategory: "GENERAL",
      amountCents: 1000,
      balanceAfterCents: 9000,
      discountType: null,
      vehicle: null,
      departureClosed: false,
    });
    expect(store.state.balances.get("ana")).toBe(9000);
    expect(store.state.boardings[0]).toMatchObject({
      qrCredentialId: "cred-ana",
      qrTimeStep: 100,
      registeredById: "admin-1",
      deviceId: "device-1",
      fareId: "fare-general",
    });
    expect(store.state.audits[0]).toMatchObject({ userId: "admin-1", action: "BOARDING_QR" });
  });

  it("aplica el descuento vigente y avisa al admin para revisar la credencial", async () => {
    store.state.passengers.set("ana", {
      ...ana,
      discount: {
        type: "STUDENT",
        status: "APPROVED",
        validUntil: new Date("2026-12-31T00:00:00.000Z"),
      },
    });
    const result = await board({ qr: "QR-ANA" }, ADMIN);
    expect(result).toMatchObject({
      fareCategory: "STUDENT",
      amountCents: 500,
      discountType: "STUDENT",
      discountAlreadyInUse: false,
    });
  });

  it("si el pasajero ya tiene un viaje en curso con descuento, cobra tarifa general y lo avisa", async () => {
    store.state.passengers.set("ana", {
      ...ana,
      discount: {
        type: "STUDENT",
        status: "APPROVED",
        validUntil: new Date("2026-12-31T00:00:00.000Z"),
      },
    });
    store.state.activeDiscountedPassengerIds = new Set(["ana"]);

    const result = await board({ qr: "QR-ANA" }, ADMIN);
    expect(result).toMatchObject({
      fareCategory: "GENERAL",
      amountCents: 1000,
      discountType: null,
      discountAlreadyInUse: true,
    });
  });

  it("un descuento vencido cobra la tarifa general", async () => {
    store.state.passengers.set("ana", {
      ...ana,
      discount: {
        type: "STUDENT",
        status: "APPROVED",
        validUntil: new Date("2026-11-01T00:00:00.000Z"),
      },
    });
    const result = await board({ qr: "QR-ANA" }, ADMIN);
    expect(result).toMatchObject({ fareCategory: "GENERAL", discountType: null });
  });

  it("rechaza un QR inválido con motivo claro y lo deja en la bitácora", async () => {
    const error = await errorOf(board({ qr: "PL1.basura.123456" }, ADMIN));
    expect(error.code).toBe("QR_REJECTED");
    expect(error.details.reason).toBe("TAMPERED");
    expect(error.message).toBe(qrRejectMessage("TAMPERED"));
    expect(store.runs).toBe(0);
    expect(rejectedAudits).toEqual([
      expect.objectContaining({
        action: "BOARDING_QR_REJECTED",
        userId: "admin-1",
        details: expect.objectContaining({ reason: "TAMPERED" }),
      }),
    ]);
  });

  it.each(["EXPIRED", "TAMPERED", "MALFORMED", "REVOKED"] as const)(
    "propaga el motivo %s en details.reason, mensaje y bitácora al abordar y en vista previa",
    async (reason) => {
      const verifier = new FakeVerifier(new Map(), new Map([["QR-BAD", reason]]));
      const localAudits: AuditEntry[] = [];
      const auditLogger = { log: async (entry: AuditEntry) => void localAudits.push(entry) };
      const boardLocal = createBoardWithQr<"tx">({
        verifier,
        store,
        auditLogger,
        ticketCodes: fakeTicketCodes,
        clock: { now: () => NOW },
      });
      const previewLocal = createPreviewQrBoarding<"tx">({
        verifier,
        store,
        auditLogger,
        clock: { now: () => NOW },
      });

      const previewErr = await errorOf(previewLocal({ qr: "QR-BAD" }, ADMIN));
      expect(previewErr.code).toBe("QR_REJECTED");
      expect(previewErr.details.reason).toBe(reason);
      expect(previewErr.message).toBe(qrRejectMessage(reason));

      const boardErr = await errorOf(boardLocal({ qr: "QR-BAD" }, ADMIN));
      expect(boardErr.code).toBe("QR_REJECTED");
      expect(boardErr.details.reason).toBe(reason);
      expect(boardErr.message).toBe(qrRejectMessage(reason));

      expect(localAudits).toHaveLength(2);
      expect(localAudits[0]?.details).toMatchObject({ reason });
      expect(localAudits[1]?.details).toMatchObject({ reason });
    },
  );

  it("rechaza con ALREADY_USED antes de cobrar si la credencial y paso ya se usaron en otra salida", async () => {
    await board({ qr: "QR-ANA" }, ADMIN);
    // Cambia a otra salida distinta para probar reutilización del mismo código TOTP.
    store.state.departure = {
      ...store.state.departure!,
      id: "dep-2",
      occupiedSeats: 0,
      activeSeats: [],
    };

    const previewErr = await errorOf(preview({ qr: "QR-ANA" }, ADMIN));
    expect(previewErr.code).toBe("QR_REJECTED");
    expect(previewErr.details.reason).toBe("ALREADY_USED");
    expect(previewErr.message).toBe(qrRejectMessage("ALREADY_USED"));

    const boardErr = await errorOf(board({ qr: "QR-ANA" }, ADMIN));
    expect(boardErr.code).toBe("QR_REJECTED");
    expect(boardErr.details.reason).toBe("ALREADY_USED");
    expect(boardErr.message).toBe(qrRejectMessage("ALREADY_USED"));
    expect(store.state.balances.get("ana")).toBe(9000); // no se cobró dos veces
    expect(rejectedAudits).toEqual([
      expect.objectContaining({
        action: "BOARDING_QR_REJECTED",
        details: expect.objectContaining({ reason: "ALREADY_USED" }),
      }),
      expect.objectContaining({
        action: "BOARDING_QR_REJECTED",
        details: expect.objectContaining({ reason: "ALREADY_USED" }),
      }),
    ]);
  });

  it("traduce Prisma P2002 del índice único de QR a QR_REJECTED con reason ALREADY_USED", async () => {
    const prismaError = new Prisma.PrismaClientKnownRequestError(
      "Unique constraint failed on the constraint: `boardings_qr_credential_id_qr_time_step_key`",
      {
        code: "P2002",
        clientVersion: "7.10.1",
        meta: { target: ["qr_credential_id", "qr_time_step"] },
      },
    );
    const mapped = toBoardingError(prismaError);
    expect(mapped).toBeInstanceOf(BoardingError);
    expect((mapped as BoardingError).code).toBe("QR_REJECTED");
    expect((mapped as BoardingError).details.reason).toBe("ALREADY_USED");
    expect((mapped as BoardingError).message).toBe(qrRejectMessage("ALREADY_USED"));

    // Si la carrera ocurre al insertar (P2002), boardWithQr también lo registra en bitácora.
    const racingStore: BoardingStore<"tx"> = {
      ...store,
      run: (work) => store.run(work),
      lockBoardingDeparture: (tx, dockId) => store.lockBoardingDeparture(tx, dockId),
      findPassenger: (tx, userId) => store.findPassenger(tx, userId),
      hasActiveBoarding: (tx, depId, userId) => store.hasActiveBoarding(tx, depId, userId),
      listBoardedVehicleIds: (tx, depId) => store.listBoardedVehicleIds(tx, depId),
      getPassengerDepartureBoardings: (tx, depId, userId) =>
        store.getPassengerDepartureBoardings(tx, depId, userId),
      hasUsedQrCode: async () => false,
      hasActiveDiscountedBoarding: (tx, userId) => store.hasActiveDiscountedBoarding(tx, userId),
      listPassengerVehicles: (tx, ownerId) => store.listPassengerVehicles(tx, ownerId),
      getVehicleSpace: (tx, depId, space) => store.getVehicleSpace(tx, depId, space),
      listFares: () => store.listFares(),
      getBalance: (tx, userId) => store.getBalance(tx, userId),
      createBoarding: async () => {
        throw toBoardingError(prismaError);
      },
      occupySeat: (tx, input) => store.occupySeat(tx, input),
    };
    const boardRacing = createBoardWithQr<"tx">({
      verifier: new FakeVerifier(new Map([["QR-ANA", qrAna]])),
      store: racingStore,
      auditLogger: { log: async (entry) => void rejectedAudits.push(entry) },
      ticketCodes: fakeTicketCodes,
      clock: { now: () => NOW },
    });

    const err = await errorOf(boardRacing({ qr: "QR-ANA" }, ADMIN));
    expect(err.code).toBe("QR_REJECTED");
    expect(err.details.reason).toBe("ALREADY_USED");
    expect(rejectedAudits).toEqual([
      expect.objectContaining({
        action: "BOARDING_QR_REJECTED",
        details: expect.objectContaining({ reason: "ALREADY_USED" }),
      }),
    ]);
  });

  it("exige muelle asignado y computadora autorizada", async () => {
    expect((await errorOf(board({ qr: "QR-ANA" }, { ...ADMIN, dockId: null }))).code).toBe(
      "NO_DOCK_ASSIGNED",
    );
    expect((await errorOf(board({ qr: "QR-ANA" }, { ...ADMIN, deviceId: null }))).code).toBe(
      "AUTHORIZED_DEVICE_REQUIRED",
    );
    expect(store.runs).toBe(0);
  });

  it("valida la entrada con Zod", async () => {
    await expect(board({ qr: "" }, ADMIN)).rejects.toBeInstanceOf(InputError);
    await expect(board({ qr: "x".repeat(201) }, ADMIN)).rejects.toBeInstanceOf(InputError);
    await expect(board({ qr: "QR-ANA", mode: "OTRO" }, ADMIN)).rejects.toBeInstanceOf(InputError);
    // Elegir vehículo solo tiene sentido al abordar con vehículo.
    await expect(
      board({ qr: "QR-ANA", mode: "PEDESTRIAN", vehicleId: CAR_ID }, ADMIN),
    ).rejects.toBeInstanceOf(InputError);
    await expect(
      board({ qr: "QR-ANA", mode: "VEHICLE", vehicleId: "no-uuid" }, ADMIN),
    ).rejects.toBeInstanceOf(InputError);
  });

  it("sin salida abordando en el muelle del admin no cobra", async () => {
    const otherDock = { ...ADMIN, dockId: "dock-val" };
    expect((await errorOf(board({ qr: "QR-ANA" }, otherDock))).code).toBe("NO_DEPARTURE_BOARDING");
    expect(store.state.balances.get("ana")).toBe(10_000);
  });

  it("con la embarcación llena no cobra (cero sobreventa)", async () => {
    store.state.departure!.occupiedSeats = 3;
    expect((await errorOf(board({ qr: "QR-ANA" }, ADMIN))).code).toBe("DEPARTURE_FULL");
    expect(store.state.balances.get("ana")).toBe(10_000);
  });

  it("rechaza a un pasajero inactivo o sin cuenta", async () => {
    store.state.passengers.set("ana", { ...ana, active: false });
    const inactiveErr = await errorOf(board({ qr: "QR-ANA" }, ADMIN));
    expect(inactiveErr.code).toBe("PASSENGER_NOT_ACTIVE");
    expect(inactiveErr.message).toBe("La cuenta del pasajero está bloqueada o inactiva.");
    store.state.passengers.delete("ana");
    expect((await errorOf(board({ qr: "QR-ANA" }, ADMIN))).code).toBe("PASSENGER_NOT_ACTIVE");
  });

  it("no deja volver a cobrar el mismo código QR (mismo paso) en la misma salida", async () => {
    await board({ qr: "QR-ANA" }, ADMIN);
    const error = await errorOf(board({ qr: "QR-ANA" }, ADMIN));
    expect(error.code).toBe("QR_REJECTED");
    expect(error.details.reason).toBe("ALREADY_USED");
    expect(store.state.balances.get("ana")).toBe(9000); // un solo cobro
  });

  it("con saldo insuficiente no cobra y dice cuánto falta (RF-047)", async () => {
    store.state.balances.set("ana", 350);
    const error = await errorOf(board({ qr: "QR-ANA" }, ADMIN));
    expect(error.code).toBe("INSUFFICIENT_BALANCE");
    expect(error.details).toMatchObject({ shortfallCents: 650, fareCents: 1000 });
    expect(store.state.balances.get("ana")).toBe(350);
    expect(store.state.boardings).toHaveLength(0);
  });

  it("si no hay tarifa configurada no cobra", async () => {
    store.state.fares = [];
    expect((await errorOf(board({ qr: "QR-ANA" }, ADMIN))).code).toBe("FARE_NOT_CONFIGURED");
    expect(store.state.balances.get("ana")).toBe(10_000);
  });

  it("al ocupar el último lugar cierra la salida", async () => {
    store.state.departure!.occupiedSeats = 2;
    store.state.departure!.activeSeats = [1, 2];
    const result = await board({ qr: "QR-ANA" }, ADMIN);
    expect(result.seatNumber).toBe(3);
    expect(result.departureClosed).toBe(true);
    expect(store.state.closed).toBe(true);
  });

  it("reutiliza el número libre más bajo cuando se canceló un lugar (40/40, se cancela el 4 → recibe el 4)", async () => {
    store.state.departure!.passengerCapacity = 40;
    store.state.departure!.occupiedSeats = 39;
    store.state.departure!.activeSeats = Array.from({ length: 40 }, (_, i) => i + 1).filter(
      (seat) => seat !== 4,
    );
    const result = await board({ qr: "QR-ANA" }, ADMIN);
    expect(result.seatNumber).toBe(4);
    expect(result.seats).toEqual([4]);
    expect(result.departureClosed).toBe(true);
  });

  it("si falla un paso a la mitad, no se aplica ninguno (saldo intacto)", async () => {
    store.failOn = "occupySeat";
    await expect(board({ qr: "QR-ANA" }, ADMIN)).rejects.toThrow("falla simulada");
    expect(store.state.balances.get("ana")).toBe(10_000);
    expect(store.state.boardings).toHaveLength(0);
    expect(store.state.departure!.occupiedSeats).toBe(0);
  });

  it("si el saldo cambió al mismo tiempo, repite la transacción completa una sola vez", async () => {
    store.concurrentFailures = 1;
    const result = await board({ qr: "QR-ANA" }, ADMIN);
    expect(result.seatNumber).toBe(1);
    expect(store.runs).toBe(2);
    expect(store.state.boardings).toHaveLength(1);
    expect(store.state.balances.get("ana")).toBe(9000);
  });
});

describe("abordar el transbordador con vehículo", () => {
  const car: BoardingVehicle = {
    id: CAR_ID,
    vehicleTypeId: 1,
    vehicleTypeName: "Automóvil",
    vehicleSpace: "CAR",
    plate: "YZA-123",
    description: "Nissan Versa gris",
  };
  const moto: BoardingVehicle = {
    ...car,
    id: MOTO_ID,
    vehicleTypeId: 2,
    vehicleTypeName: "Motocicleta",
    vehicleSpace: "SMALL",
    plate: "M-1",
  };

  beforeEach(() => {
    setup();
    store.state.departure = {
      ...store.state.departure!,
      vesselKind: "FERRY",
      vesselName: "Transbordador 1",
      passengerCapacity: 10,
    };
    store.state.fares = [
      fare({
        id: "fare-ped",
        vesselKind: "FERRY",
        category: "PEDESTRIAN",
        amount: Money.fromPesos("1.00"),
      }),
      fare({
        id: "fare-car",
        vesselKind: "FERRY",
        category: "VEHICLE",
        vehicleTypeId: 1,
        amount: Money.fromPesos("15.00"),
      }),
    ];
    store.state.vehicles.set("ana", [car, moto]);
    store.state.vehicleSpace.set("CAR", { capacity: 1, occupied: 0 });
  });

  it("a pie paga la tarifa de peatón del transbordador", async () => {
    const result = await board({ qr: "QR-ANA" }, ADMIN);
    expect(result).toMatchObject({ fareCategory: "PEDESTRIAN", amountCents: 100, vehicle: null });
  });

  it("pide elegir el vehículo sin cobrar todavía", async () => {
    const error = await errorOf(board({ qr: "QR-ANA", mode: "VEHICLE" }, ADMIN));
    expect(error.code).toBe("VEHICLE_CHOICE_REQUIRED");
    expect(error.details.vehicles).toEqual([
      expect.objectContaining({ id: CAR_ID, plate: "YZA-123" }),
      expect.objectContaining({ id: MOTO_ID }),
    ]);
    expect(store.state.balances.get("ana")).toBe(10_000);
  });

  it("cobra la tarifa del tipo de vehículo y ocupa su espacio", async () => {
    const result = await board({ qr: "QR-ANA", mode: "VEHICLE", vehicleId: CAR_ID }, ADMIN);
    expect(result).toMatchObject({
      fareCategory: "VEHICLE",
      amountCents: 1500,
      vehicle: { plate: "YZA-123", vehicleTypeName: "Automóvil" },
    });
    expect(store.state.vehicleSpace.get("CAR")?.occupied).toBe(1);
    expect(store.state.boardings[0]?.vehicleId).toBe(CAR_ID);
  });

  it("sin espacio para ese tipo de vehículo no cobra", async () => {
    store.state.vehicleSpace.set("CAR", { capacity: 1, occupied: 1 });
    const carError = await errorOf(
      board({ qr: "QR-ANA", mode: "VEHICLE", vehicleId: CAR_ID }, ADMIN),
    );
    expect(carError.code).toBe("VEHICLE_SPACE_FULL");
    expect(carError.message).toContain("Ya no hay espacio para autos y camionetas");
    // La motocicleta no tiene espacios configurados en esta salida.
    const motoError = await errorOf(
      board({ qr: "QR-ANA", mode: "VEHICLE", vehicleId: MOTO_ID }, ADMIN),
    );
    expect(motoError.code).toBe("VEHICLE_SPACE_FULL");
    expect(motoError.message).toContain("Ya no hay espacio para motos y bicicletas");
    expect(store.state.balances.get("ana")).toBe(10_000);
  });

  it("rechaza un vehículo que no es del pasajero", async () => {
    const otherId = "33333333-3333-4333-8333-333333333333";
    expect(
      (await errorOf(board({ qr: "QR-ANA", mode: "VEHICLE", vehicleId: otherId }, ADMIN))).code,
    ).toBe("VEHICLE_NOT_FOUND");
  });

  it("si el pasajero no tiene vehículos lo dice", async () => {
    store.state.vehicles.set("ana", []);
    expect((await errorOf(board({ qr: "QR-ANA", mode: "VEHICLE" }, ADMIN))).code).toBe(
      "VEHICLE_NOT_FOUND",
    );
  });

  it("la lancha no lleva vehículos", async () => {
    store.state.departure!.vesselKind = "BOAT";
    const error = await errorOf(board({ qr: "QR-ANA", mode: "VEHICLE", vehicleId: CAR_ID }, ADMIN));
    expect(error.code).toBe("VEHICLE_NOT_ALLOWED_ON_BOAT");
    expect(error.message).toBe(
      "Este QR trae un vehículo. Cambia a Transbordador o pide al pasajero su QR de peatón.",
    );
  });

  it("si el QR trae un vehículo del pasajero, aborda en modo VEHICLE sin preguntar al admin", async () => {
    const qrWithCar = buildQrPayload({
      credentialId: "cred-ana",
      code: "123456",
      vehicleId: CAR_ID,
    });
    board = createBoardWithQr<"tx">({
      verifier: new FakeVerifier(new Map([[qrWithCar, { ...qrAna, vehicleId: CAR_ID }]])),
      store,
      auditLogger: { log: async (entry) => void rejectedAudits.push(entry) },
      clock: { now: () => NOW },
    });

    // El admin escanea sin cambiar el radio (mode por defecto: PEDESTRIAN).
    const result = await board({ qr: qrWithCar }, ADMIN);
    expect(result).toMatchObject({
      fareCategory: "VEHICLE",
      amountCents: 1500,
      vehicle: { plate: "YZA-123", vehicleTypeName: "Automóvil" },
    });
    expect(store.state.vehicleSpace.get("CAR")?.occupied).toBe(1);
    expect(store.state.boardings[0]?.vehicleId).toBe(CAR_ID);
  });

  it("si el QR trae un vehículo ajeno o inactivo, rechaza con mensaje claro y no cobra", async () => {
    const foreignId = "44444444-4444-4444-8444-444444444444";
    const qrWithForeign = buildQrPayload({
      credentialId: "cred-ana",
      code: "123456",
      vehicleId: foreignId,
    });
    board = createBoardWithQr<"tx">({
      verifier: new FakeVerifier(new Map([[qrWithForeign, { ...qrAna, vehicleId: foreignId }]])),
      store,
      auditLogger: { log: async (entry) => void rejectedAudits.push(entry) },
      clock: { now: () => NOW },
    });

    const error = await errorOf(board({ qr: qrWithForeign }, ADMIN));
    expect(error.code).toBe("VEHICLE_NOT_FOUND");
    expect(error.message).toBe("El vehículo del QR no pertenece al pasajero o ya no está activo.");
    expect(store.state.balances.get("ana")).toBe(10_000);
    expect(store.state.boardings).toHaveLength(0);
  });

  it("si el QR trae un vehículo pero el pasajero no tiene ninguno activo, no cobra", async () => {
    store.state.vehicles.set("ana", []);
    const qrWithCar = buildQrPayload({
      credentialId: "cred-ana",
      code: "123456",
      vehicleId: CAR_ID,
    });
    board = createBoardWithQr<"tx">({
      verifier: new FakeVerifier(new Map([[qrWithCar, { ...qrAna, vehicleId: CAR_ID }]])),
      store,
      auditLogger: { log: async (entry) => void rejectedAudits.push(entry) },
      clock: { now: () => NOW },
    });

    const error = await errorOf(board({ qr: qrWithCar }, ADMIN));
    expect(error.code).toBe("VEHICLE_NOT_FOUND");
    expect(error.message).toBe("El vehículo del QR no pertenece al pasajero o ya no está activo.");
    expect(store.state.balances.get("ana")).toBe(10_000);
  });

  it("si el QR trae vehículo pero la embarcación abordando es una lancha, rechaza sin cobrar", async () => {
    store.state.departure!.vesselKind = "BOAT";
    const qrWithCar = buildQrPayload({
      credentialId: "cred-ana",
      code: "123456",
      vehicleId: CAR_ID,
    });
    board = createBoardWithQr<"tx">({
      verifier: new FakeVerifier(new Map([[qrWithCar, { ...qrAna, vehicleId: CAR_ID }]])),
      store,
      auditLogger: { log: async (entry) => void rejectedAudits.push(entry) },
      clock: { now: () => NOW },
    });

    const error = await errorOf(board({ qr: qrWithCar, vesselKind: "BOAT" }, ADMIN));
    expect(error.code).toBe("VEHICLE_NOT_ALLOWED_ON_BOAT");
    expect(error.message).toBe(
      "Este QR trae un vehículo. Cambia a Transbordador o pide al pasajero su QR de peatón.",
    );
    expect(store.state.balances.get("ana")).toBe(10_000);
    expect(store.state.boardings).toHaveLength(0);
  });
});

describe("QR con varios boletos (hasta 5) y credencial física", () => {
  beforeEach(() => {
    setup();
    store.state.departure!.passengerCapacity = 10;
  });

  it("cobra 3 boletos en una sola venta aplicando el descuento solo al titular", async () => {
    store.state.passengers.set("ana", {
      ...ana,
      discount: {
        type: "STUDENT",
        status: "APPROVED",
        validUntil: new Date("2026-12-31T00:00:00.000Z"),
      },
    });

    const result = await board({ qr: "QR-ANA", ticketCount: 3 }, ADMIN);

    expect(result).toMatchObject({
      seatNumber: 1,
      seats: [1, 2, 3],
      ticketCount: 3,
      fareCategory: "STUDENT",
      amountCents: 500,
      totalCents: 2500, // $5 titular + 2 × $10 acompañantes
      balanceAfterCents: 7500,
      discountType: "STUDENT",
      physicalCredential: null,
      companionTickets: [
        { seatNumber: 2, ticketCode: "TKT-0001", amountCents: 1000 },
        { seatNumber: 3, ticketCode: "TKT-0002", amountCents: 1000 },
      ],
    });
    expect(store.state.sales).toHaveLength(1);
    expect(store.state.sales[0]).toMatchObject({ ticketCount: 3, totalCents: 2500 });
    expect(store.state.boardings).toHaveLength(3);
    expect(store.state.boardings[0]).toMatchObject({
      passengerId: "ana",
      seatNumber: 1,
      qrCredentialId: "cred-ana",
      ticketCode: null,
    });
    expect(store.state.boardings[1]).toMatchObject({
      passengerId: null,
      vehicleId: null,
      seatNumber: 2,
      qrCredentialId: null,
      qrTimeStep: null,
      ticketCode: "TKT-0001",
      fareCategory: "GENERAL",
    });
    expect(store.state.departure!.occupiedSeats).toBe(3);
  });

  it("rechaza 6 boletos o 0 boletos con Zod", async () => {
    await expect(board({ qr: "QR-ANA", ticketCount: 6 }, ADMIN)).rejects.toBeInstanceOf(InputError);
    await expect(board({ qr: "QR-ANA", ticketCount: 0 }, ADMIN)).rejects.toBeInstanceOf(InputError);
    expect(store.runs).toBe(0);
  });

  it("rechaza si el cupo restante no alcanza para todos los boletos", async () => {
    store.state.departure!.occupiedSeats = 8; // quedan 2 lugares
    const error = await errorOf(board({ qr: "QR-ANA", ticketCount: 3 }, ADMIN));
    expect(error.code).toBe("NOT_ENOUGH_SEATS");
    expect(error.message).toBe("Solo quedan 2 lugares.");
    expect(store.state.balances.get("ana")).toBe(10_000);
    expect(store.state.boardings).toHaveLength(0);
  });

  it("rechaza si el saldo no alcanza para el total de los boletos y muestra el total", async () => {
    store.state.balances.set("ana", 2500); // $25 < $30 (3 × $10)
    const error = await errorOf(board({ qr: "QR-ANA", ticketCount: 3 }, ADMIN));
    expect(error.code).toBe("INSUFFICIENT_BALANCE");
    expect(error.message).toContain("30.00");
    expect(error.message).toContain("5.00");
    expect(store.state.balances.get("ana")).toBe(2500);
    expect(store.state.boardings).toHaveLength(0);
  });

  it("aplica descuento por credencial física en Lancha solo al titular", async () => {
    const result = await board(
      { qr: "QR-ANA", ticketCount: 2, physicalCredential: "INAPAM" },
      ADMIN,
    );
    expect(result).toMatchObject({
      fareCategory: "INAPAM",
      amountCents: 600,
      totalCents: 1600, // $6 titular + $10 acompañante
      discountType: "INAPAM",
      physicalCredential: "INAPAM",
      discountAlreadyInUse: false,
    });
    expect(store.state.audits[0]?.details).toMatchObject({
      ticketCount: 2,
      seatNumbers: [1, 2],
      totalCents: 1600,
      physicalCredential: "INAPAM",
    });
  });

  it("rechaza credencial física en Transbordador", async () => {
    store.state.departure!.vesselKind = "FERRY";
    store.state.fares = [
      fare({
        id: "fare-ped",
        vesselKind: "FERRY",
        category: "PEDESTRIAN",
        amount: Money.fromPesos("1.00"),
      }),
    ];
    const error = await errorOf(board({ qr: "QR-ANA", physicalCredential: "STUDENT" }, ADMIN));
    expect(error.code).toBe("PHYSICAL_CREDENTIAL_NOT_ALLOWED");
    expect(store.state.balances.get("ana")).toBe(10_000);
  });

  it("si el descuento ya está en uso, la credencial física cobra tarifa general y avisa", async () => {
    store.state.activeDiscountedPassengerIds = new Set(["ana"]);
    const result = await board(
      { qr: "QR-ANA", ticketCount: 2, physicalCredential: "STUDENT" },
      ADMIN,
    );
    expect(result).toMatchObject({
      fareCategory: "GENERAL",
      amountCents: 1000,
      totalCents: 2000,
      discountType: null,
      physicalCredential: null,
      discountAlreadyInUse: true,
    });
  });

  it("permite dos viajes activos en salidas distintas y aplica el descuento solo al primero", async () => {
    store.state.passengers.set("ana", {
      ...ana,
      discount: {
        type: "STUDENT",
        status: "APPROVED",
        validUntil: new Date("2027-01-01T00:00:00.000Z"),
      },
    });
    const verifierWithTwoSteps = new FakeVerifier(
      new Map([
        ["QR-ANA-1", { userId: "ana", credentialId: "cred-ana", timeStep: 100 }],
        ["QR-ANA-2", { userId: "ana", credentialId: "cred-ana", timeStep: 101 }],
      ]),
    );
    const boardTwo = createBoardWithQr({
      verifier: verifierWithTwoSteps,
      store,
      auditLogger: { log: async () => {} },
      ticketCodes: fakeTicketCodes,
      clock: { now: () => NOW },
    });

    const first = await boardTwo({ qr: "QR-ANA-1" }, ADMIN);
    expect(first).toMatchObject({
      fareCategory: "STUDENT",
      amountCents: 500,
      discountAlreadyInUse: false,
    });

    // Segunda salida distinta mientras el primer viaje sigue activo: se permite abordar,
    // pero sin volver a aplicar el descuento.
    store.state.departure = {
      ...store.state.departure!,
      id: "dep-2",
      vesselName: "Lancha 2",
      occupiedSeats: 0,
      activeSeats: [],
    };
    const second = await boardTwo({ qr: "QR-ANA-2" }, ADMIN);
    expect(second).toMatchObject({
      fareCategory: "GENERAL",
      amountCents: 1000,
      discountAlreadyInUse: true,
    });
    expect(store.state.boardings.filter((b) => b.status === "BOARDED")).toHaveLength(2);
  });

  it("en Transbordador con vehículo, los acompañantes pagan tarifa PEDESTRIAN", async () => {
    const car: BoardingVehicle = {
      id: CAR_ID,
      vehicleTypeId: 1,
      vehicleTypeName: "Automóvil",
      vehicleSpace: "CAR",
      plate: "YZA-123",
      description: "Nissan Versa gris",
    };
    store.state.departure!.vesselKind = "FERRY";
    store.state.fares = [
      fare({
        id: "fare-ped",
        vesselKind: "FERRY",
        category: "PEDESTRIAN",
        amount: Money.fromPesos("1.00"),
      }),
      fare({
        id: "fare-car",
        vesselKind: "FERRY",
        category: "VEHICLE",
        vehicleTypeId: 1,
        amount: Money.fromPesos("15.00"),
      }),
    ];
    store.state.vehicles.set("ana", [car]);
    store.state.vehicleSpace.set("CAR", { capacity: 5, occupied: 0 });

    const result = await board(
      { qr: "QR-ANA", mode: "VEHICLE", vehicleId: CAR_ID, ticketCount: 3 },
      ADMIN,
    );
    expect(result).toMatchObject({
      ticketCount: 3,
      fareCategory: "VEHICLE",
      amountCents: 1500,
      totalCents: 1700, // $15 auto + 2 × $1 peatón
      seats: [1, 2, 3],
    });
    expect(store.state.vehicleSpace.get("CAR")?.occupied).toBe(1);
    expect(store.state.departure!.occupiedSeats).toBe(3);
  });
});

describe("vista previa del QR (previewQrBoarding)", () => {
  beforeEach(() => {
    setup();
    store.state.departure!.passengerCapacity = 4;
    store.state.departure!.occupiedSeats = 1; // 3 lugares libres
  });

  it("devuelve titular, saldo, tarifas, maxTickets y NO cobra ni crea abordajes", async () => {
    const result = await preview({ qr: "QR-ANA" }, ADMIN);

    expect(result).toMatchObject({
      passengerName: "Ana Pérez",
      balanceCents: 10_000,
      vesselKind: "BOAT",
      holderFare: { category: "GENERAL", amountCents: 1000 },
      companionFare: { category: "GENERAL", amountCents: 1000 },
      hasAppDiscount: false,
      discountAlreadyInUse: false,
      physicalCredentialFares: { STUDENT: 500, INAPAM: 600 },
      maxTickets: 3,
      departure: {
        vesselName: "Lancha 1",
        destinationDockName: "Villa Allende",
        availableSeats: 3,
      },
    });
    expect(store.state.balances.get("ana")).toBe(10_000);
    expect(store.state.boardings).toHaveLength(0);
    expect(store.state.departure!.occupiedSeats).toBe(1);
  });

  it("limita maxTickets a 5 aunque queden más lugares", async () => {
    store.state.departure!.passengerCapacity = 20;
    store.state.departure!.occupiedSeats = 0;
    const result = await preview({ qr: "QR-ANA" }, ADMIN);
    expect(result.maxTickets).toBe(5);
  });

  it("rechaza QR inválido dejando bitácora BOARDING_QR_REJECTED", async () => {
    const error = await errorOf(preview({ qr: "PL1.invalido.000000" }, ADMIN));
    expect(error.code).toBe("QR_REJECTED");
    expect(rejectedAudits).toEqual([
      expect.objectContaining({ action: "BOARDING_QR_REJECTED", userId: "admin-1" }),
    ]);
  });
});

describe("boletos que no caben: apartados en la siguiente lancha confirmada (solo Lancha)", () => {
  const nextBoat: LockedNextDeparture & { dockId: string } = {
    id: "dep-next",
    dockId: "dock-coa",
    status: "QUEUED",
    vesselKind: "BOAT",
    vesselName: "Lancha 2",
    vesselCode: "L-02",
    destinationDockName: "Villa Allende",
    passengerCapacity: 10,
    occupiedSeats: 0,
    arrivalConfirmedAt: NOW,
    activeSeats: [],
  };

  beforeEach(() => {
    setup();
    store.state.departure!.passengerCapacity = 5;
    store.state.departure!.occupiedSeats = 3; // quedan 2 lugares
    store.state.departure!.activeSeats = [1, 2, 3];
    store.state.nextDeparture = { ...nextBoat, activeSeats: [] };
  });

  it("vista previa incluye nextDeparture y amplía maxTickets con el excedente", async () => {
    const result = await preview({ qr: "QR-ANA" }, ADMIN);
    expect(result.departure.availableSeats).toBe(2);
    expect(result.nextDeparture).toEqual({
      id: "dep-next",
      vesselName: "Lancha 2",
      vesselCode: "L-02",
      // 10 lugares libres, pero el pasajero puede tener a lo más 5 boletos por salida.
      availableSeats: 5,
    });
    expect(result.maxTickets).toBe(5);
  });

  it("pide 3 con 2 libres y siguiente confirmada → 2 en actual + 1 apartado en la siguiente", async () => {
    store.state.passengers.set("ana", {
      ...ana,
      discount: {
        type: "STUDENT",
        status: "APPROVED",
        validUntil: new Date("2026-12-31T00:00:00.000Z"),
      },
    });

    const result = await board({ qr: "QR-ANA", ticketCount: 3 }, ADMIN);

    expect(result).toMatchObject({
      seatNumber: 4,
      seats: [4, 5],
      ticketCount: 3,
      fareCategory: "STUDENT",
      amountCents: 500,
      totalCents: 2500, // $5 titular + $10 acompañante actual + $10 apartado
      balanceAfterCents: 7500,
      departureClosed: true,
      companionTickets: [{ seatNumber: 5, ticketCode: "TKT-0001", amountCents: 1000 }],
      reserved: {
        departureId: "dep-next",
        vesselName: "Lancha 2",
        vesselCode: "L-02",
        seats: [1],
        ticketCodes: ["TKT-0002"],
        totalCents: 1000,
      },
    });

    expect(store.state.sales).toHaveLength(2);
    expect(store.state.sales[0]).toMatchObject({ ticketCount: 2, totalCents: 1500 });
    expect(store.state.sales[1]).toMatchObject({ ticketCount: 1, totalCents: 1000 });
    expect(store.state.balances.get("ana")).toBe(7500);
    expect(store.state.departure!.occupiedSeats).toBe(5);
    expect(store.state.nextDeparture!.occupiedSeats).toBe(1);

    const reservedBoarding = store.state.boardings.find((b) => b.departureId === "dep-next");
    expect(reservedBoarding).toMatchObject({
      passengerId: null,
      fareCategory: "GENERAL",
      seatNumber: 1,
      ticketCode: "TKT-0002",
    });

    const reservedAudit = store.state.audits.find((a) => a.action === "QR_BOARDING_RESERVED_NEXT");
    expect(reservedAudit?.details).toEqual({
      departureId: "dep-next",
      saleId: store.state.sales[1]!.id,
      ticketCount: 1,
      seatNumbers: [1],
      totalCents: 1000,
      originSaleId: store.state.sales[0]!.id,
    });
  });

  it("sin siguiente lancha confirmada rechaza y no cobra nada", async () => {
    store.state.nextDeparture = null;
    const prev = await preview({ qr: "QR-ANA" }, ADMIN);
    expect(prev.nextDeparture).toBeNull();
    expect(prev.maxTickets).toBe(2);

    const error = await errorOf(board({ qr: "QR-ANA", ticketCount: 3 }, ADMIN));
    expect(error.code).toBe("NOT_ENOUGH_SEATS");
    expect(store.state.balances.get("ana")).toBe(10_000);
    expect(store.state.sales).toHaveLength(0);
    expect(store.state.boardings).toHaveLength(0);
  });

  it("siguiente lancha sin llegada confirmada no cuenta", async () => {
    store.state.nextDeparture!.arrivalConfirmedAt = null;
    const prev = await preview({ qr: "QR-ANA" }, ADMIN);
    expect(prev.nextDeparture).toBeNull();
    expect(prev.maxTickets).toBe(2);

    const error = await errorOf(board({ qr: "QR-ANA", ticketCount: 3 }, ADMIN));
    expect(error.code).toBe("NOT_ENOUGH_SEATS");
    expect(store.state.balances.get("ana")).toBe(10_000);
    expect(store.state.boardings).toHaveLength(0);
  });

  it("en Transbordador nunca ofrece ni cobra excedente", async () => {
    store.state.departure!.vesselKind = "FERRY";
    store.state.fares = [
      fare({
        id: "fare-ped",
        vesselKind: "FERRY",
        category: "PEDESTRIAN",
        amount: Money.fromPesos("1.00"),
      }),
    ];

    const prev = await preview({ qr: "QR-ANA" }, ADMIN);
    expect(prev.nextDeparture).toBeNull();
    expect(prev.maxTickets).toBe(2);

    const error = await errorOf(board({ qr: "QR-ANA", ticketCount: 3 }, ADMIN));
    expect(error.code).toBe("NOT_ENOUGH_SEATS");
    expect(store.state.balances.get("ana")).toBe(10_000);
    expect(store.state.boardings).toHaveLength(0);
  });

  it("con saldo insuficiente para el total (actual + apartado) rechaza sin cobrar nada", async () => {
    store.state.balances.set("ana", 2500); // alcanza para 2 ($20) pero no para 3 ($30)
    const error = await errorOf(board({ qr: "QR-ANA", ticketCount: 3 }, ADMIN));
    expect(error.code).toBe("INSUFFICIENT_BALANCE");
    expect(error.details).toMatchObject({ fareCents: 3000, shortfallCents: 500 });
    expect(store.state.balances.get("ana")).toBe(2500);
    expect(store.state.sales).toHaveLength(0);
    expect(store.state.boardings).toHaveLength(0);
    expect(store.state.departure!.occupiedSeats).toBe(3);
    expect(store.state.nextDeparture!.occupiedSeats).toBe(0);
  });
});

describe("volver a pasar el QR en la misma salida (solo Lancha)", () => {
  let boardMulti: ReturnType<typeof createBoardWithQr<"tx">>;
  let previewMulti: ReturnType<typeof createPreviewQrBoarding<"tx">>;

  beforeEach(() => {
    setup();
    store.state.departure!.passengerCapacity = 10;
    const verifier = new FakeVerifier(
      new Map([
        ["QR-STEP-1", { userId: "ana", credentialId: "cred-ana", timeStep: 100 }],
        ["QR-STEP-2", { userId: "ana", credentialId: "cred-ana", timeStep: 101 }],
        ["QR-STEP-3", { userId: "ana", credentialId: "cred-ana", timeStep: 102 }],
      ]),
    );
    const auditLogger = { log: async (entry: AuditEntry) => void rejectedAudits.push(entry) };
    boardMulti = createBoardWithQr<"tx">({
      verifier,
      store,
      auditLogger,
      ticketCodes: fakeTicketCodes,
      clock: { now: () => NOW },
    });
    previewMulti = createPreviewQrBoarding<"tx">({
      verifier,
      store,
      auditLogger,
      clock: { now: () => NOW },
    });
  });

  it("permite 2 + 3 = 5 boletos en la misma salida de Lancha y muestra existingTickets en vista previa", async () => {
    await boardMulti({ qr: "QR-STEP-1", ticketCount: 2 }, ADMIN);

    const prev = await previewMulti({ qr: "QR-STEP-2" }, ADMIN);
    expect(prev.existingTickets).toEqual({
      count: 2,
      seats: [1, 2],
      hasOwnSeat: true,
      remaining: 3,
    });
    expect(prev.maxTickets).toBe(3);

    const second = await boardMulti({ qr: "QR-STEP-2", ticketCount: 3 }, ADMIN);
    expect(second).toMatchObject({
      seatNumber: 3,
      seats: [3, 4, 5],
      ticketCount: 3,
      totalCents: 3000,
    });
    expect(store.state.sales).toHaveLength(2);
    expect(store.state.boardings.filter((b) => b.status === "BOARDED")).toHaveLength(5);
  });

  it("con 5 boletos activos rechaza con TICKET_LIMIT_REACHED en vista previa y cobro", async () => {
    await boardMulti({ qr: "QR-STEP-1", ticketCount: 5 }, ADMIN);

    const prevErr = await errorOf(previewMulti({ qr: "QR-STEP-2" }, ADMIN));
    expect(prevErr.code).toBe("TICKET_LIMIT_REACHED");
    expect(prevErr.message).toBe(
      "El pasajero ya tiene 5 boletos en esta lancha (el máximo por QR).",
    );

    const boardErr = await errorOf(boardMulti({ qr: "QR-STEP-2", ticketCount: 1 }, ADMIN));
    expect(boardErr.code).toBe("TICKET_LIMIT_REACHED");
    expect(boardErr.message).toBe(
      "El pasajero ya tiene 5 boletos en esta lancha (el máximo por QR).",
    );
  });

  it("con 5 boletos y 2 cancelados permite comprar hasta 2 más (y rechaza 3)", async () => {
    await boardMulti({ qr: "QR-STEP-1", ticketCount: 5 }, ADMIN);

    // Simula cancelación de 2 boletos de acompañante (lugares 4 y 5).
    store.state.boardings[3]!.status = "CANCELLED";
    store.state.boardings[4]!.status = "CANCELLED";
    store.state.departure!.occupiedSeats = 3;
    store.state.departure!.activeSeats = [1, 2, 3];

    const prev = await previewMulti({ qr: "QR-STEP-2" }, ADMIN);
    expect(prev.existingTickets).toEqual({
      count: 3,
      seats: [1, 2, 3],
      hasOwnSeat: true,
      remaining: 2,
    });
    expect(prev.maxTickets).toBe(2);

    const tooMany = await errorOf(boardMulti({ qr: "QR-STEP-2", ticketCount: 3 }, ADMIN));
    expect(tooMany.code).toBe("TICKET_LIMIT_REACHED");

    const ok = await boardMulti({ qr: "QR-STEP-2", ticketCount: 2 }, ADMIN);
    expect(ok.seats).toEqual([4, 5]);
    expect(store.state.boardings.filter((b) => b.status === "BOARDED")).toHaveLength(5);
  });

  it("si el titular sigue activo, los boletos nuevos son todos de acompañante sin descuento", async () => {
    store.state.passengers.set("ana", {
      ...ana,
      discount: {
        type: "STUDENT",
        status: "APPROVED",
        validUntil: new Date("2026-12-31T00:00:00.000Z"),
      },
    });

    const first = await boardMulti({ qr: "QR-STEP-1", ticketCount: 1 }, ADMIN);
    expect(first.fareCategory).toBe("STUDENT");
    expect(first.amountCents).toBe(500);

    const prev = await previewMulti({ qr: "QR-STEP-2" }, ADMIN);
    expect(prev.holderFare).toEqual({ category: "GENERAL", amountCents: 1000 });
    expect(prev.existingTickets?.hasOwnSeat).toBe(true);

    const second = await boardMulti({ qr: "QR-STEP-2", ticketCount: 2 }, ADMIN);
    expect(second).toMatchObject({
      fareCategory: "GENERAL",
      amountCents: 1000,
      totalCents: 2000,
      discountType: null,
      discountAlreadyInUse: false,
      seats: [2, 3],
    });
    expect(second.companionTickets).toHaveLength(2);
    expect(second.companionTickets.map((t) => t.seatNumber)).toEqual([2, 3]);

    // En BD: ambos nuevos abordajes tienen passengerId nulo, tarifa GENERAL y ticketCode propio,
    // y el primero guarda qrCredentialId + qrTimeStep para mantener el QR de un solo uso.
    const newBoardings = store.state.boardings.slice(1);
    expect(newBoardings).toHaveLength(2);
    expect(newBoardings[0]).toMatchObject({
      passengerId: null,
      fareCategory: "GENERAL",
      qrCredentialId: "cred-ana",
      qrTimeStep: 101,
      seatNumber: 2,
    });
    expect(newBoardings[0]!.ticketCode).toBeTruthy();
    expect(newBoardings[1]).toMatchObject({
      passengerId: null,
      fareCategory: "GENERAL",
      qrCredentialId: null,
      qrTimeStep: null,
      seatNumber: 3,
    });
    expect(newBoardings[1]!.ticketCode).toBeTruthy();
  });

  it("si el titular canceló su propio lugar, la nueva compra es normal y aplica su descuento", async () => {
    store.state.passengers.set("ana", {
      ...ana,
      discount: {
        type: "STUDENT",
        status: "APPROVED",
        validUntil: new Date("2026-12-31T00:00:00.000Z"),
      },
    });

    await boardMulti({ qr: "QR-STEP-1", ticketCount: 2 }, ADMIN);
    // El titular cancela su propio lugar (asiento 1); queda activo su acompañante (asiento 2).
    store.state.boardings[0]!.status = "CANCELLED";
    store.state.departure!.occupiedSeats = 1;
    store.state.departure!.activeSeats = [2];

    const prev = await previewMulti({ qr: "QR-STEP-2" }, ADMIN);
    expect(prev.existingTickets).toEqual({
      count: 1,
      seats: [2],
      hasOwnSeat: false,
      remaining: 4,
    });
    expect(prev.holderFare).toEqual({ category: "STUDENT", amountCents: 500 });

    const second = await boardMulti({ qr: "QR-STEP-2", ticketCount: 2 }, ADMIN);
    expect(second).toMatchObject({
      seatNumber: 1, // reutiliza el lugar 1 libre más bajo
      seats: [1, 3],
      fareCategory: "STUDENT",
      amountCents: 500,
      totalCents: 1500, // $5 titular + $10 acompañante
      discountType: "STUDENT",
    });
    const newHolder = store.state.boardings[2]!;
    expect(newHolder).toMatchObject({
      passengerId: "ana",
      fareCategory: "STUDENT",
      seatNumber: 1,
      ticketCode: null,
    });
  });

  describe("Transbordador: volver a pasar el QR con otro vehículo o acompañantes", () => {
    const car: BoardingVehicle = {
      id: CAR_ID,
      vehicleTypeId: 1,
      vehicleTypeName: "Automóvil",
      vehicleSpace: "CAR",
      plate: "ABC-123",
      color: "Blanco",
      description: "Nissan Versa Blanco",
    };
    const moto: BoardingVehicle = {
      id: MOTO_ID,
      vehicleTypeId: 3,
      vehicleTypeName: "Motocicleta",
      vehicleSpace: "SMALL",
      plate: "MOT-456",
      color: "Rojo",
      description: "Honda Cargo Rojo",
    };

    beforeEach(() => {
      store.state.departure!.vesselKind = "FERRY";
      store.state.departure!.passengerCapacity = 40;
      store.state.balances.set("ana", 500_00);
      store.state.vehicles.set("ana", [car, moto]);
      store.state.vehicleSpace = new Map([
        ["CAR", { capacity: 15, occupied: 0 }],
        ["SMALL", { capacity: 10, occupied: 0 }],
      ]);
      store.state.fares = [
        fare({
          id: "fare-ped",
          vesselKind: "FERRY",
          category: "PEDESTRIAN",
          vehicleTypeId: null,
          amount: Money.fromPesos("2.00"),
        }),
        fare({
          id: "fare-car",
          vesselKind: "FERRY",
          category: "VEHICLE",
          vehicleTypeId: 1,
          amount: Money.fromPesos("60.00"),
        }),
        fare({
          id: "fare-moto",
          vesselKind: "FERRY",
          category: "VEHICLE",
          vehicleTypeId: 3,
          amount: Money.fromPesos("25.00"),
        }),
      ];
    });

    it("pasajero que ya abordó con vehículo A vuelve a escanear con vehículo B: cobra B, sin passengerId, con vehicleId B y ocupa espacio B", async () => {
      const first = await boardMulti(
        { qr: "QR-STEP-1", mode: "VEHICLE", vehicleId: CAR_ID, ticketCount: 1 },
        ADMIN,
      );
      expect(first.extraVehicle).toBe(false);
      expect(first.amountCents).toBe(6000);

      const second = await boardMulti(
        { qr: "QR-STEP-2", mode: "VEHICLE", vehicleId: MOTO_ID, ticketCount: 1 },
        ADMIN,
      );
      expect(second).toMatchObject({
        seatNumber: 2,
        seats: [2],
        ticketCount: 1,
        fareCategory: "VEHICLE",
        amountCents: 2500,
        totalCents: 2500,
        extraVehicle: true,
        vehicle: { plate: "MOT-456", vehicleTypeName: "Motocicleta", color: "Rojo" },
      });
      expect(second.companionTickets).toHaveLength(1);
      expect(second.companionTickets[0]).toMatchObject({
        seatNumber: 2,
        amountCents: 2500,
      });

      const extraBoarding = store.state.boardings[1]!;
      expect(extraBoarding).toMatchObject({
        passengerId: null,
        vehicleId: MOTO_ID,
        seatNumber: 2,
        fareCategory: "VEHICLE",
        qrCredentialId: "cred-ana",
        qrTimeStep: 101,
      });
      expect(extraBoarding.ticketCode).toBeTruthy();
      expect(store.state.departure!.occupiedSeats).toBe(2);
      expect(store.state.vehicleSpace.get("CAR")!.occupied).toBe(1);
      expect(store.state.vehicleSpace.get("SMALL")!.occupied).toBe(1);
      expect(store.state.audits[1]?.details).toMatchObject({
        vehicleId: MOTO_ID,
        extraVehicle: true,
      });
    });

    it("mismo vehículo A otra vez se rechaza con VEHICLE_ALREADY_BOARDED sin cobrar", async () => {
      await boardMulti(
        { qr: "QR-STEP-1", mode: "VEHICLE", vehicleId: CAR_ID, ticketCount: 1 },
        ADMIN,
      );
      const balanceBefore = store.state.balances.get("ana");

      const prevErr = await errorOf(
        previewMulti({ qr: "QR-STEP-2", mode: "VEHICLE", vehicleId: CAR_ID }, ADMIN),
      );
      expect(prevErr.code).toBe("VEHICLE_ALREADY_BOARDED");
      expect(prevErr.message).toBe("Ese vehículo ya va en este transbordador.");

      const boardErr = await errorOf(
        boardMulti({ qr: "QR-STEP-2", mode: "VEHICLE", vehicleId: CAR_ID, ticketCount: 1 }, ADMIN),
      );
      expect(boardErr.code).toBe("VEHICLE_ALREADY_BOARDED");
      expect(boardErr.message).toBe("Ese vehículo ya va en este transbordador.");
      expect(store.state.balances.get("ana")).toBe(balanceBefore);
      expect(store.state.boardings).toHaveLength(1);
    });

    it("VEHICLE_CHOICE_REQUIRED excluye los vehículos ya abordados y si todos ya van lanza VEHICLE_ALREADY_BOARDED", async () => {
      await boardMulti(
        { qr: "QR-STEP-1", mode: "VEHICLE", vehicleId: CAR_ID, ticketCount: 1 },
        ADMIN,
      );

      const choiceErr = await errorOf(previewMulti({ qr: "QR-STEP-2", mode: "VEHICLE" }, ADMIN));
      expect(choiceErr.code).toBe("VEHICLE_CHOICE_REQUIRED");
      expect(choiceErr.details.vehicles).toEqual([
        {
          id: MOTO_ID,
          plate: "MOT-456",
          color: "Rojo",
          description: "Honda Cargo Rojo",
          vehicleTypeName: "Motocicleta",
        },
      ]);

      await boardMulti(
        { qr: "QR-STEP-2", mode: "VEHICLE", vehicleId: MOTO_ID, ticketCount: 1 },
        ADMIN,
      );

      const allBoardedPrev = await errorOf(
        previewMulti({ qr: "QR-STEP-3", mode: "VEHICLE" }, ADMIN),
      );
      expect(allBoardedPrev.code).toBe("VEHICLE_ALREADY_BOARDED");
      expect(allBoardedPrev.message).toBe(
        "Todos los vehículos de Ana Pérez ya van en este transbordador.",
      );

      const allBoardedCharge = await errorOf(
        boardMulti({ qr: "QR-STEP-3", mode: "VEHICLE", ticketCount: 1 }, ADMIN),
      );
      expect(allBoardedCharge.code).toBe("VEHICLE_ALREADY_BOARDED");
      expect(allBoardedCharge.message).toBe(
        "Todos los vehículos de Ana Pérez ya van en este transbordador.",
      );
    });

    it("segundo escaneo a pie con 2 boletos cobra 2 acompañantes PEDESTRIAN sin ocupar espacio de vehículo", async () => {
      await boardMulti(
        { qr: "QR-STEP-1", mode: "VEHICLE", vehicleId: CAR_ID, ticketCount: 1 },
        ADMIN,
      );

      const second = await boardMulti(
        { qr: "QR-STEP-2", mode: "PEDESTRIAN", ticketCount: 2 },
        ADMIN,
      );
      expect(second).toMatchObject({
        seats: [2, 3],
        ticketCount: 2,
        fareCategory: "PEDESTRIAN",
        amountCents: 200,
        totalCents: 400,
        extraVehicle: false,
        vehicle: null,
      });
      expect(second.companionTickets).toHaveLength(2);
      expect(store.state.boardings[1]).toMatchObject({
        passengerId: null,
        vehicleId: null,
        fareCategory: "PEDESTRIAN",
      });
      expect(store.state.boardings[2]).toMatchObject({
        passengerId: null,
        vehicleId: null,
        fareCategory: "PEDESTRIAN",
      });
      expect(store.state.vehicleSpace.get("CAR")!.occupied).toBe(1);
      expect(store.state.vehicleSpace.get("SMALL")!.occupied).toBe(0);
    });

    it("respeta el límite de 5 boletos activos en transbordador (con 4 rechaza 2; con 5 rechaza 1)", async () => {
      await boardMulti(
        { qr: "QR-STEP-1", mode: "VEHICLE", vehicleId: CAR_ID, ticketCount: 4 },
        ADMIN,
      );

      const overLimit = await errorOf(
        boardMulti({ qr: "QR-STEP-2", mode: "PEDESTRIAN", ticketCount: 2 }, ADMIN),
      );
      expect(overLimit.code).toBe("TICKET_LIMIT_REACHED");
      expect(overLimit.message).toBe(
        "El pasajero ya tiene 4 boletos en este transbordador. Solo puede comprar 1 más.",
      );

      await boardMulti(
        { qr: "QR-STEP-2", mode: "VEHICLE", vehicleId: MOTO_ID, ticketCount: 1 },
        ADMIN,
      );

      const prevFull = await errorOf(previewMulti({ qr: "QR-STEP-3", mode: "PEDESTRIAN" }, ADMIN));
      expect(prevFull.code).toBe("TICKET_LIMIT_REACHED");
      expect(prevFull.message).toBe(
        "El pasajero ya tiene 5 boletos en este transbordador (el máximo por QR).",
      );

      const boardFull = await errorOf(
        boardMulti({ qr: "QR-STEP-3", mode: "PEDESTRIAN", ticketCount: 1 }, ADMIN),
      );
      expect(boardFull.code).toBe("TICKET_LIMIT_REACHED");
      expect(boardFull.message).toBe(
        "El pasajero ya tiene 5 boletos en este transbordador (el máximo por QR).",
      );
    });

    it("vista previa con vehículo extra devuelve existingTickets, extraVehicle: true y holderFare del vehículo B", async () => {
      await boardMulti(
        { qr: "QR-STEP-1", mode: "VEHICLE", vehicleId: CAR_ID, ticketCount: 2 },
        ADMIN,
      );

      const prev = await previewMulti(
        { qr: "QR-STEP-2", mode: "VEHICLE", vehicleId: MOTO_ID },
        ADMIN,
      );
      expect(prev.existingTickets).toEqual({
        count: 2,
        seats: [1, 2],
        hasOwnSeat: true,
        remaining: 3,
      });
      expect(prev.extraVehicle).toBe(true);
      expect(prev.holderFare).toEqual({ category: "VEHICLE", amountCents: 2500 });
      expect(prev.companionFare).toEqual({ category: "PEDESTRIAN", amountCents: 200 });
      expect(prev.vehicle).toEqual({
        id: MOTO_ID,
        plate: "MOT-456",
        vehicleTypeName: "Motocicleta",
        vehicleSpace: "SMALL",
        color: "Rojo",
      });
      expect(prev.maxTickets).toBe(3);
    });

    it("toBoardingError traduce P2002 de boardings_one_active_per_vehicle a VEHICLE_ALREADY_BOARDED", () => {
      const prismaErr = new Prisma.PrismaClientKnownRequestError(
        "Unique constraint failed on the constraint: `boardings_one_active_per_vehicle`",
        {
          code: "P2002",
          clientVersion: "7.10.1",
          meta: { target: ["boardings_one_active_per_vehicle"] },
        },
      );
      const mapped = toBoardingError(prismaErr);
      expect(mapped).toBeInstanceOf(BoardingError);
      expect((mapped as BoardingError).code).toBe("VEHICLE_ALREADY_BOARDED");
      expect((mapped as BoardingError).message).toBe("Ese vehículo ya va en este transbordador.");
    });
  });
});
