/**
 * Escaneo del QR contra PostgreSQL de verdad (#44): bloqueo de la salida, cupo, cobro y
 * lugar en una sola transacción. Requiere `docker compose up -d` y `npm run db:test:prepare`.
 *
 * Los datos de prueba no se borran al final: la bitácora es inmutable y apunta a los
 * usuarios. Cada corrida usa nombres únicos, así que no chocan entre sí.
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createBoardWithQr, type BoardingActor } from "@/application/boarding/board-with-qr";
import { createCancelBoarding } from "@/application/boarding/cancel-boarding";
import { createCancelMyTickets } from "@/application/boarding/cancel-my-tickets";
import type { QrScanResult, QrScanVerifier, ScannedQr } from "@/application/boarding/ports";
import { createCancelDeparture } from "@/application/departures/cancel-departure";
import { BoardingError } from "@/domain/boarding/boarding";
import { DomainError } from "@/domain/shared/domain-error";
import { Money } from "@/domain/shared/money";
import { PrismaClient } from "@/generated/prisma/client";
import { cryptoTicketCodeGenerator } from "@/infrastructure/boarding/crypto-ticket-code-generator";
import { createPrismaBoardingQueries } from "@/infrastructure/boarding/prisma-boarding-queries";
import { PrismaBoardingStore } from "@/infrastructure/boarding/prisma-boarding-store";
import { PrismaDepartureRepository } from "@/infrastructure/departures/prisma-departure-repository";
import { PrismaDriverVesselUsageRepository } from "@/infrastructure/trips/prisma-driver-vessel-usage-repository";

const url = process.env.DATABASE_URL_TEST;
const prisma = url ? new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) }) : null;

const run = `${Math.random().toString(36).slice(2, 6)}${Date.now().toString(36).slice(-6)}`;
let seq = 0;
/** Nombre único y corto: el número va primero para que sobreviva al recortarlo. */
const uniq = (prefix: string) => `${prefix}${++seq}${run}`.slice(0, 30);

/** El QR ya verificado: aquí se prueba la transacción, no la firma TOTP (#20 tiene sus pruebas). */
class MapVerifier implements QrScanVerifier {
  readonly codes = new Map<string, ScannedQr>();
  async verify(raw: string): Promise<QrScanResult> {
    const found = this.codes.get(raw);
    return found ? { valid: true, ...found } : { valid: false, reason: "TAMPERED" };
  }
}

describe.skipIf(!prisma)("escaneo del QR en PostgreSQL", () => {
  const db = prisma!;
  const verifier = new MapVerifier();
  let fareCents = 0;
  let adminId = "";
  let destinationDockId = "";

  async function createDock() {
    const code = uniq("Q").slice(0, 10);
    return db.dock.create({
      data: { code, name: `Muelle ${code}`, latitude: "18.1", longitude: "-94.4" },
    });
  }

  /** Muelle con su admin, computadora autorizada y una salida abordando. */
  async function createBoardingDock(capacity: number) {
    const dock = await createDock();
    const admin = await db.user.create({
      data: {
        email: `${uniq("adm")}@pasolanchas.test`,
        fullName: "Admin de escaneo",
        passwordHash: "test-hash",
        role: "ADMIN",
        status: "ACTIVE",
        dockId: dock.id,
      },
    });
    adminId = admin.id;
    const device = await db.authorizedDevice.create({
      data: {
        dockId: dock.id,
        name: "Taquilla de prueba",
        deviceTokenHash: uniq("dev"),
        status: "APPROVED",
        requestedById: admin.id,
        approvedById: admin.id,
        approvedAt: new Date(),
      },
    });
    const vessel = await db.vessel.create({
      data: {
        code: uniq("L").slice(0, 10),
        name: "Lancha de prueba",
        kind: "BOAT",
        registration: uniq("MAT"),
        passengerCapacity: capacity,
      },
    });
    const departure = await db.departure.create({
      data: {
        vesselKind: "BOAT",
        arrivalConfirmedAt: new Date(),
        vesselId: vessel.id,
        originDockId: dock.id,
        destinationDockId,
        status: "BOARDING",
        passengerCapacity: capacity,
        boardingStartedAt: new Date(),
      },
    });
    const actor: BoardingActor = { adminId: admin.id, dockId: dock.id, deviceId: device.id };
    return { dock, vessel, departure, actor };
  }

  /** Pasajero activo con monedero, credencial QR y su código ya "escaneable". */
  async function createPassenger(balance: string) {
    const user = await db.user.create({
      data: {
        email: `${uniq("pas")}@pasolanchas.test`,
        fullName: `Pasajero ${seq}`,
        passwordHash: "test-hash",
        role: "PASSENGER",
        status: "ACTIVE",
      },
    });
    await db.wallet.create({ data: { userId: user.id, balance } });
    const credential = await db.qrCredential.create({
      data: { userId: user.id, totpSecretEnc: Buffer.from("no-se-usa") },
    });
    const qr = `QR-${user.id}`;
    verifier.codes.set(qr, { userId: user.id, credentialId: credential.id, timeStep: 1 });
    return { user, qr };
  }

  const balanceOf = async (userId: string) =>
    Money.fromPesos((await db.wallet.findUniqueOrThrow({ where: { userId } })).balance).cents;

  const board = (store = new PrismaBoardingStore(db)) =>
    createBoardWithQr({
      verifier,
      store,
      auditLogger: { log: async () => {} },
      ticketCodes: cryptoTicketCodeGenerator,
    });

  beforeAll(async () => {
    destinationDockId = (await createDock()).id;
    const now = new Date();
    const current = await db.fare.findFirst({
      where: {
        vesselKind: "BOAT",
        category: "GENERAL",
        vehicleTypeId: null,
        validFrom: { lte: now },
        OR: [{ validTo: null }, { validTo: { gt: now } }],
      },
    });
    if (current) {
      fareCents = Money.fromPesos(current.amount).cents;
    } else {
      const creator = await db.user.create({
        data: {
          email: `${uniq("tar")}@pasolanchas.test`,
          fullName: "Tarifas de prueba",
          passwordHash: "test-hash",
          role: "ADMIN",
          status: "ACTIVE",
        },
      });
      await db.fare.create({
        data: {
          vesselKind: "BOAT",
          category: "GENERAL",
          amount: "10.00",
          validFrom: new Date(now.getTime() - 60_000),
          createdById: creator.id,
        },
      });
      fareCents = 1000;
    }
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("20 escaneos simultáneos en una salida de 10 lugares: exactamente 10 abordajes y 10 cobros", async () => {
    const { departure, actor } = await createBoardingDock(10);
    const passengers = await Promise.all(
      Array.from({ length: 20 }, () => createPassenger("100.00")),
    );

    const results = await Promise.allSettled(passengers.map(({ qr }) => board()({ qr }, actor)));

    const ok = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(ok).toHaveLength(10);
    expect(rejected).toHaveLength(10);
    for (const r of rejected) {
      expect(r.reason).toBeInstanceOf(BoardingError);
      // Ya llena: la salida se cerró (no hay otra abordando) o se ve sin lugares.
      expect(["NO_DEPARTURE_BOARDING", "DEPARTURE_FULL"]).toContain(r.reason.code);
    }

    const boardings = await db.boarding.findMany({
      where: { departureId: departure.id },
      orderBy: { seatNumber: "asc" },
    });
    expect(boardings.map((b) => b.seatNumber)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

    const after = await db.departure.findUniqueOrThrow({ where: { id: departure.id } });
    expect(after.occupiedSeats).toBe(10);
    expect(after.status).toBe("BOARDING_CLOSED");

    const charges = await db.walletTransaction.count({
      where: { type: "FARE_CHARGE", saleId: { in: boardings.map((b) => b.saleId) } },
    });
    expect(charges).toBe(10);
    const balances = await Promise.all(passengers.map(({ user }) => balanceOf(user.id)));
    const total = balances.reduce((sum, cents) => sum + cents, 0);
    expect(total).toBe(20 * 10_000 - 10 * fareCents);

    const sales = await db.sale.findMany({ where: { id: { in: boardings.map((b) => b.saleId) } } });
    expect(sales.every((s) => s.channel === "QR_BALANCE" && s.ticketCount === 1)).toBe(true);
    const audits = await db.auditLog.count({
      where: { entity: "boardings", entityId: { in: boardings.map((b) => b.id) } },
    });
    expect(audits).toBe(10);
  }, 15_000);

  it("el mismo QR dos veces al mismo tiempo se cobra una sola vez", async () => {
    const { departure, actor } = await createBoardingDock(10);
    const { user, qr } = await createPassenger("100.00");

    const results = await Promise.allSettled([board()({ qr }, actor), board()({ qr }, actor)]);

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const failure = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(failure?.reason.code).toBe("QR_REJECTED");
    expect((failure?.reason as BoardingError).details.reason).toBe("ALREADY_USED");
    expect(await db.boarding.count({ where: { departureId: departure.id } })).toBe(1);
    expect(await balanceOf(user.id)).toBe(10_000 - fareCents);
  });

  it("el mismo QR en dos muelles a la vez solo se cobra en uno (QR de un solo uso)", async () => {
    const first = await createBoardingDock(10);
    const second = await createBoardingDock(10);
    const { user, qr } = await createPassenger("100.00");

    const results = await Promise.allSettled([
      board()({ qr }, first.actor),
      board()({ qr }, second.actor),
    ]);

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const failure = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(failure?.reason).toBeInstanceOf(BoardingError);
    expect(failure?.reason.code).toBe("QR_REJECTED");
    expect((failure?.reason as BoardingError).details.reason).toBe("ALREADY_USED");
    expect(await balanceOf(user.id)).toBe(10_000 - fareCents);
  });

  it("si falla un paso a la mitad, el saldo no cambia y no queda venta ni abordaje", async () => {
    const { departure, actor } = await createBoardingDock(10);
    const { user, qr } = await createPassenger("100.00");

    class FailingStore extends PrismaBoardingStore {
      override async occupySeat(): Promise<never> {
        throw new Error("falla simulada después de cobrar");
      }
    }

    await expect(board(new FailingStore(db))({ qr }, actor)).rejects.toThrow("falla simulada");
    expect(await balanceOf(user.id)).toBe(10_000);
    expect(await db.boarding.count({ where: { departureId: departure.id } })).toBe(0);
    expect(await db.sale.count({ where: { passengerId: user.id } })).toBe(0);
    const after = await db.departure.findUniqueOrThrow({ where: { id: departure.id } });
    expect(after.occupiedSeats).toBe(0);
  });

  it("con saldo insuficiente no cobra y dice cuánto falta", async () => {
    const { actor } = await createBoardingDock(10);
    const { user, qr } = await createPassenger("0.50");

    const error = await board()({ qr }, actor).catch((e: BoardingError) => e);
    expect(error).toBeInstanceOf(BoardingError);
    expect((error as BoardingError).code).toBe("INSUFFICIENT_BALANCE");
    expect((error as BoardingError).details.shortfallCents).toBe(fareCents - 50);
    expect(await balanceOf(user.id)).toBe(50);
  });

  it("al llenarse la salida pasa a abordar la siguiente de la fila", async () => {
    const { dock, departure, actor } = await createBoardingDock(1);
    const nextVessel = await db.vessel.create({
      data: {
        code: uniq("N").slice(0, 10),
        name: "Lancha siguiente",
        kind: "BOAT",
        registration: uniq("MAT"),
        passengerCapacity: 5,
      },
    });
    const next = await db.departure.create({
      data: {
        vesselKind: "BOAT",
        arrivalConfirmedAt: new Date(),
        vesselId: nextVessel.id,
        originDockId: dock.id,
        destinationDockId,
        status: "QUEUED",
        queuePosition: 1,
        passengerCapacity: 5,
      },
    });
    const thirdVessel = await db.vessel.create({
      data: {
        code: uniq("N").slice(0, 10),
        name: "Lancha tercera",
        kind: "BOAT",
        registration: uniq("MAT"),
        passengerCapacity: 5,
      },
    });
    const third = await db.departure.create({
      data: {
        vesselKind: "BOAT",
        arrivalConfirmedAt: new Date(),
        vesselId: thirdVessel.id,
        originDockId: dock.id,
        destinationDockId,
        status: "QUEUED",
        queuePosition: 2,
        passengerCapacity: 5,
      },
    });
    const first = await createPassenger("100.00");
    const second = await createPassenger("100.00");

    const confirmation = await board()({ qr: first.qr }, actor);
    expect(confirmation).toMatchObject({ seatNumber: 1, departureClosed: true });

    const closed = await db.departure.findUniqueOrThrow({ where: { id: departure.id } });
    const promoted = await db.departure.findUniqueOrThrow({ where: { id: next.id } });
    expect(closed.status).toBe("BOARDING_CLOSED");
    expect(promoted.status).toBe("BOARDING");
    expect(promoted.queuePosition).toBeNull();
    // La fila se renumera igual que en Operación del muelle (#43): la tercera pasa a ser la 1.
    const stillQueued = await db.departure.findUniqueOrThrow({ where: { id: third.id } });
    expect(stillQueued).toMatchObject({ status: "QUEUED", queuePosition: 1 });

    // El siguiente pasajero ya aborda la nueva embarcación, en su lugar 1.
    const nextConfirmation = await board()({ qr: second.qr }, actor);
    expect(nextConfirmation).toMatchObject({ seatNumber: 1, vesselName: "Lancha siguiente" });
  });

  it("el transbordador cobra por tipo de vehículo y ocupa su espacio", async () => {
    const { dock, actor } = await createBoardingDock(10);
    // Convertir la salida en transbordador con un tipo de vehículo propio de esta prueba.
    const carType = await db.vehicleType.create({
      data: { name: uniq("Auto"), space: "CAR" },
    });
    const suvType = await db.vehicleType.create({
      data: { name: uniq("Camioneta"), space: "CAR" },
    });
    const ferry = await db.vessel.create({
      data: {
        code: uniq("T").slice(0, 10),
        name: "Transbordador de prueba",
        kind: "FERRY",
        registration: uniq("MAT"),
        passengerCapacity: 10,
      },
    });
    await db.departure.updateMany({
      where: { originDockId: dock.id, status: "BOARDING" },
      data: { status: "CANCELLED" },
    });
    const departure = await db.departure.create({
      data: {
        vesselKind: "FERRY",
        arrivalConfirmedAt: new Date(),
        vesselId: ferry.id,
        originDockId: dock.id,
        destinationDockId,
        status: "BOARDING",
        passengerCapacity: 10,
        vehicleCapacity: { create: { space: "CAR", capacity: 1 } },
      },
    });
    await db.fare.createMany({
      data: [
        {
          vesselKind: "FERRY",
          category: "VEHICLE",
          vehicleTypeId: carType.id,
          amount: "15.00",
          validFrom: new Date(Date.now() - 60_000),
          createdById: adminId,
        },
        {
          vesselKind: "FERRY",
          category: "VEHICLE",
          vehicleTypeId: suvType.id,
          amount: "20.00",
          validFrom: new Date(Date.now() - 60_000),
          createdById: adminId,
        },
      ],
    });
    const owner = await createPassenger("100.00");
    const vehicle = await db.vehicle.create({
      data: {
        ownerId: owner.user.id,
        vehicleTypeId: carType.id,
        brand: "Nissan",
        model: "Versa",
        color: "Gris",
        plate: uniq("P").slice(0, 15),
      },
    });
    const other = await createPassenger("100.00");
    const otherVehicle = await db.vehicle.create({
      data: {
        ownerId: other.user.id,
        vehicleTypeId: suvType.id,
        brand: "Ford",
        model: "Ranger",
        color: "Rojo",
        plate: uniq("P").slice(0, 15),
      },
    });

    const choice = await board()({ qr: owner.qr, mode: "VEHICLE" }, actor).catch((e) => e);
    expect(choice.code).toBe("VEHICLE_CHOICE_REQUIRED");
    expect(choice.details.vehicles).toEqual([expect.objectContaining({ id: vehicle.id })]);

    const confirmation = await board()(
      { qr: owner.qr, mode: "VEHICLE", vehicleId: vehicle.id },
      actor,
    );
    expect(confirmation).toMatchObject({ fareCategory: "VEHICLE", amountCents: 1500 });
    const space = await db.departureVehicleSpaceCapacity.findUniqueOrThrow({
      where: { departureId_space: { departureId: departure.id, space: "CAR" } },
    });
    expect(space.occupied).toBe(1);

    // Espacio compartido CAR = 1: la camioneta queda rechazada y no se cobra.
    const full = await board()(
      { qr: other.qr, mode: "VEHICLE", vehicleId: otherVehicle.id },
      actor,
    ).catch((e) => e);
    expect(full.code).toBe("VEHICLE_SPACE_FULL");
    expect(full.message).toContain("Ya no hay espacio para autos y camionetas");
    expect(await balanceOf(other.user.id)).toBe(10_000);

    // Al cancelar el auto, se libera el espacio CAR y la camioneta ya cabe.
    const cancelBoarding = createCancelBoarding({ store: new PrismaBoardingStore(db) });
    await cancelBoarding(
      { boardingId: confirmation.boardingId, reason: "Pasajero desistió del cruce" },
      actor,
    );
    const spaceAfterCancel = await db.departureVehicleSpaceCapacity.findUniqueOrThrow({
      where: { departureId_space: { departureId: departure.id, space: "CAR" } },
    });
    expect(spaceAfterCancel.occupied).toBe(0);

    const suvConfirmation = await board()(
      { qr: other.qr, mode: "VEHICLE", vehicleId: otherVehicle.id },
      actor,
    );
    expect(suvConfirmation).toMatchObject({ fareCategory: "VEHICLE", amountCents: 2000 });
    const spaceAfterSuv = await db.departureVehicleSpaceCapacity.findUniqueOrThrow({
      where: { departureId_space: { departureId: departure.id, space: "CAR" } },
    });
    expect(spaceAfterSuv.occupied).toBe(1);
  });

  it("dos escaneos simultáneos del mismo pasajero con descuento solo otorgan un descuento y al volver a terminar el viaje se recupera", async () => {
    const now = new Date();
    const existingStudent = await db.fare.findFirst({
      where: {
        vesselKind: "BOAT",
        category: "STUDENT",
        vehicleTypeId: null,
        validFrom: { lte: now },
        OR: [{ validTo: null }, { validTo: { gt: now } }],
      },
    });
    if (!existingStudent) {
      await db.fare.create({
        data: {
          vesselKind: "BOAT",
          category: "STUDENT",
          amount: "5.00",
          validFrom: new Date(now.getTime() - 60_000),
          createdById: adminId,
        },
      });
    }

    const firstDock = await createBoardingDock(10);
    const secondDock = await createBoardingDock(10);
    const { user } = await createPassenger("100.00");
    await db.discountRequest.create({
      data: {
        userId: user.id,
        discountType: "STUDENT",
        credentialPhotoUrl: "credentials/test.jpg",
        status: "APPROVED",
        validUntil: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        reviewedById: adminId,
        reviewedAt: now,
      },
    });

    const credential = await db.qrCredential.findFirstOrThrow({ where: { userId: user.id } });
    const qrStep1 = `QR-DISC-1-${user.id}`;
    const qrStep2 = `QR-DISC-2-${user.id}`;
    verifier.codes.set(qrStep1, { userId: user.id, credentialId: credential.id, timeStep: 10 });
    verifier.codes.set(qrStep2, { userId: user.id, credentialId: credential.id, timeStep: 11 });

    // Dos escaneos simultáneos en muelles distintos con distintos timeStep:
    // solo uno recibe tarifa STUDENT y el otro recibe GENERAL con discountAlreadyInUse=true.
    const [r1, r2] = await Promise.all([
      board()({ qr: qrStep1 }, firstDock.actor),
      board()({ qr: qrStep2 }, secondDock.actor),
    ]);

    const categories = [r1.fareCategory, r2.fareCategory].sort();
    expect(categories).toEqual(["GENERAL", "STUDENT"]);
    const generalResult = r1.fareCategory === "GENERAL" ? r1 : r2;
    const studentResult = r1.fareCategory === "STUDENT" ? r1 : r2;
    expect(generalResult.discountAlreadyInUse).toBe(true);
    expect(studentResult.discountAlreadyInUse).toBe(false);

    // Al finalizar la salida donde usó el descuento, vuelve a poder usarlo en otra salida.
    const discountedDepartureId =
      r1.fareCategory === "STUDENT" ? firstDock.departure.id : secondDock.departure.id;
    await db.departure.update({
      where: { id: discountedDepartureId },
      data: { status: "FINISHED", arrivedAt: new Date() },
    });

    const thirdDock = await createBoardingDock(10);
    const qrStep3 = `QR-DISC-3-${user.id}`;
    verifier.codes.set(qrStep3, { userId: user.id, credentialId: credential.id, timeStep: 12 });
    const r3 = await board()({ qr: qrStep3 }, thirdDock.actor);
    expect(r3.fareCategory).toBe("STUDENT");
    expect(r3.discountAlreadyInUse).toBe(false);
  });

  it("aparta 1 boleto en la siguiente lancha confirmada, cancelarla reembolsa al titular y el chofer no puede soltar una lancha con apartados", async () => {
    const { dock, departure: currentDep, actor } = await createBoardingDock(2);
    const nextVessel = await db.vessel.create({
      data: {
        code: uniq("A").slice(0, 10),
        name: "Lancha apartada",
        kind: "BOAT",
        registration: uniq("MAT"),
        passengerCapacity: 5,
      },
    });
    const driver = await db.user.create({
      data: {
        email: `${uniq("chf")}@pasolanchas.test`,
        fullName: "Chofer de prueba",
        passwordHash: "test-hash",
        role: "DRIVER",
        status: "ACTIVE",
      },
    });
    await db.vesselDriver.create({
      data: {
        vesselId: nextVessel.id,
        driverId: driver.id,
        activeSince: new Date(),
      },
    });
    const nextDep = await db.departure.create({
      data: {
        vesselKind: "BOAT",
        arrivalConfirmedAt: new Date(),
        vesselId: nextVessel.id,
        driverId: driver.id,
        originDockId: dock.id,
        destinationDockId,
        status: "QUEUED",
        queuePosition: 1,
        passengerCapacity: 5,
      },
    });

    const { user, qr } = await createPassenger("100.00");
    const confirmation = await board()({ qr, ticketCount: 3 }, actor);

    expect(confirmation.seats).toEqual([1, 2]);
    expect(confirmation.departureClosed).toBe(true);
    expect(confirmation.reserved).toMatchObject({
      departureId: nextDep.id,
      vesselName: "Lancha apartada",
      vesselCode: nextVessel.code,
      seats: [1],
      totalCents: fareCents,
    });
    expect(await balanceOf(user.id)).toBe(10_000 - 3 * fareCents);

    // La lancha actual se cerró y la siguiente pasó a BOARDING conservando su lugar apartado.
    const currentAfter = await db.departure.findUniqueOrThrow({ where: { id: currentDep.id } });
    const nextAfter = await db.departure.findUniqueOrThrow({ where: { id: nextDep.id } });
    expect(currentAfter.status).toBe("BOARDING_CLOSED");
    expect(nextAfter.status).toBe("BOARDING");
    expect(nextAfter.occupiedSeats).toBe(1);

    // Cancelar esa salida reembolsa al titular y marca el lugar apartado como CANCELLED.
    const depRepo = new PrismaDepartureRepository(db);
    const cancelDeparture = createCancelDeparture(
      depRepo,
      { now: () => new Date() },
      { log: async () => {} },
    );
    const cancelResult = await cancelDeparture({
      departureId: nextDep.id,
      cancelReason: "Falla mecánica antes de zarpar",
      actorUserId: actor.adminId,
      actorDockId: dock.id,
    });
    expect(cancelResult.cancelledBoardingsCount).toBe(1);
    expect(cancelResult.refundedBalanceCount).toBe(1);
    expect(await balanceOf(user.id)).toBe(10_000 - 2 * fareCents);

    const reservedBoardingAfter = await db.boarding.findFirstOrThrow({
      where: { departureId: nextDep.id },
    });
    expect(reservedBoardingAfter.status).toBe("CANCELLED");

    // El chofer NO puede soltar la embarcación ni cambiar de muelle si su salida QUEUED tiene apartados.
    const queuedWithReservation = await db.departure.create({
      data: {
        vesselKind: "BOAT",
        arrivalConfirmedAt: new Date(),
        vesselId: nextVessel.id,
        driverId: driver.id,
        originDockId: dock.id,
        destinationDockId,
        status: "QUEUED",
        queuePosition: 1,
        passengerCapacity: 5,
        occupiedSeats: 1,
      },
    });
    const fare = await db.fare.findFirstOrThrow({
      where: { vesselKind: "BOAT", category: "GENERAL" },
    });
    const reservedSale = await db.sale.create({
      data: {
        channel: "QR_BALANCE",
        passengerId: user.id,
        registeredById: actor.adminId,
        deviceId: actor.deviceId!,
        paymentMethod: "BALANCE",
        ticketCount: 1,
        totalAmount: Money.fromCents(fareCents).toDecimalString(),
      },
    });
    await db.boarding.create({
      data: {
        departureId: queuedWithReservation.id,
        saleId: reservedSale.id,
        passengerId: null,
        seatNumber: 1,
        fareId: fare.id,
        fareCategory: "GENERAL",
        amountCharged: Money.fromCents(fareCents).toDecimalString(),
        ticketCode: cryptoTicketCodeGenerator.generate(),
        status: "BOARDED",
      },
    });

    const usageRepo = new PrismaDriverVesselUsageRepository(db);
    const releaseError = await usageRepo
      .releaseVesselInTx({ driverId: driver.id, at: new Date() })
      .catch((e: DomainError) => e);
    expect(releaseError).toBeInstanceOf(DomainError);
    // Una lancha con apartados siempre tiene la llegada confirmada: el chofer debe pedir salir
    // de la fila (y al confirmarlo el admin, se reembolsa a los apartados).
    expect((releaseError as DomainError).code).toBe("QUEUE_EXIT_REQUIRED");

    const declareError = await depRepo
      .declareDriverDockInTx({
        driverId: driver.id,
        vesselId: nextVessel.id,
        vesselKind: "BOAT",
        dockId: destinationDockId,
        destinationDockId: dock.id,
        passengerCapacity: 5,
        vehicleCapacities: [],
        declaredAt: new Date(),
      })
      .catch((e: DomainError) => e);
    expect(declareError).toBeInstanceOf(DomainError);
    expect((declareError as DomainError).code).toBe("QUEUE_EXIT_REQUIRED");
  });

  it("al cancelar un abordaje, el siguiente toma el número libre más bajo y el cancelado conserva su lugar", async () => {
    const { departure, actor } = await createBoardingDock(5);
    const [p1, p2, p3, p4] = await Promise.all([
      createPassenger("100.00"),
      createPassenger("100.00"),
      createPassenger("100.00"),
      createPassenger("100.00"),
    ]);

    const b1 = await board()({ qr: p1.qr }, actor);
    const b2 = await board()({ qr: p2.qr }, actor);
    const b3 = await board()({ qr: p3.qr }, actor);
    expect([b1.seatNumber, b2.seatNumber, b3.seatNumber]).toEqual([1, 2, 3]);

    const cancelBoarding = createCancelBoarding({ store: new PrismaBoardingStore(db) });
    await cancelBoarding({ boardingId: b2.boardingId, reason: "Cancelación de prueba" }, actor);

    const b4 = await board()({ qr: p4.qr }, actor);
    expect(b4.seatNumber).toBe(2);

    const allBoardings = await db.boarding.findMany({
      where: { departureId: departure.id },
      orderBy: [{ seatNumber: "asc" }, { createdAt: "asc" }],
    });
    const cancelled = allBoardings.find((b) => b.id === b2.boardingId);
    const reused = allBoardings.find((b) => b.id === b4.boardingId);
    expect(cancelled).toMatchObject({ seatNumber: 2, status: "CANCELLED" });
    expect(reused).toMatchObject({ seatNumber: 2, status: "BOARDED" });
  });

  it("permite dos ventas QR en la misma lancha, agrupa viajes por salida y cancela tocando ambas ventas con reembolsos correctos", async () => {
    const now = new Date();
    const existingStudent = await db.fare.findFirst({
      where: {
        vesselKind: "BOAT",
        category: "STUDENT",
        vehicleTypeId: null,
        validFrom: { lte: now },
        OR: [{ validTo: null }, { validTo: { gt: now } }],
      },
    });
    const studentFareCents = existingStudent ? Money.fromPesos(existingStudent.amount).cents : 500;
    if (!existingStudent) {
      await db.fare.create({
        data: {
          vesselKind: "BOAT",
          category: "STUDENT",
          amount: "5.00",
          validFrom: new Date(now.getTime() - 60_000),
          createdById: adminId,
        },
      });
    }

    const { departure, actor } = await createBoardingDock(10);
    const { user } = await createPassenger("100.00");
    await db.discountRequest.create({
      data: {
        userId: user.id,
        discountType: "STUDENT",
        credentialPhotoUrl: "credentials/test-multi.jpg",
        status: "APPROVED",
        validUntil: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        reviewedById: adminId,
        reviewedAt: now,
      },
    });

    const credential = await db.qrCredential.findFirstOrThrow({ where: { userId: user.id } });
    const qr1 = `QR-SAME-1-${user.id}`;
    const qr2 = `QR-SAME-2-${user.id}`;
    const qr3 = `QR-SAME-3-${user.id}`;
    verifier.codes.set(qr1, { userId: user.id, credentialId: credential.id, timeStep: 201 });
    verifier.codes.set(qr2, { userId: user.id, credentialId: credential.id, timeStep: 202 });
    verifier.codes.set(qr3, { userId: user.id, credentialId: credential.id, timeStep: 203 });

    // Compra 1: 2 boletos (titular estudiante lugar 1 + acompañante general lugar 2).
    const sale1 = await board()({ qr: qr1, ticketCount: 2 }, actor);
    expect(sale1.seats).toEqual([1, 2]);
    expect(sale1.fareCategory).toBe("STUDENT");

    // Compra 2 en la misma lancha: 2 boletos más (ambos acompañantes general, lugares 3 y 4).
    const sale2 = await board()({ qr: qr2, ticketCount: 2 }, actor);
    expect(sale2.seats).toEqual([3, 4]);
    expect(sale2.fareCategory).toBe("GENERAL");
    expect(sale2.companionTickets).toHaveLength(2);

    const spentCents = studentFareCents + 3 * fareCents;
    expect(await balanceOf(user.id)).toBe(10_000 - spentCents);

    // Consultas del pasajero agrupan ambas ventas en la misma salida.
    const queries = createPrismaBoardingQueries(db);
    const [current, trips] = await Promise.all([
      queries.findCurrentPassengerBoarding(user.id),
      queries.findActivePassengerTrips(user.id),
    ]);
    expect(current?.boardingId).toBe(sale2.boardingId);
    expect(current?.seats).toEqual([1, 2, 3, 4]);
    expect(current?.ticketCount).toBe(4);
    expect(trips).toHaveLength(1);
    expect(trips[0]).toMatchObject({
      departureId: departure.id,
      ticketCount: 4,
      seats: [1, 2, 3, 4],
      totalCents: spentCents,
    });

    // Cancelar 2 boletos desde la app: cancela el más barato (asiento 1 de venta 1)
    // y el más alto de los generales (asiento 4 de venta 2), con reembolso a cada venta.
    const cancelMyTickets = createCancelMyTickets({ store: new PrismaBoardingStore(db) });
    const cancelled = await cancelMyTickets({ saleId: sale1.saleId, count: 2 }, user.id);
    expect(cancelled).toMatchObject({
      cancelledCount: 2,
      refundCents: studentFareCents + fareCents,
      seats: [1, 4],
      remainingCount: 2,
    });
    expect(await balanceOf(user.id)).toBe(10_000 - 2 * fareCents);

    const refunds = await db.walletTransaction.findMany({
      where: { type: "REFUND", saleId: { in: [sale1.saleId, sale2.saleId] } },
    });
    expect(refunds).toHaveLength(2);
    const refundBySale = new Map(refunds.map((r) => [r.saleId, Money.fromPesos(r.amount).cents]));
    expect(refundBySale.get(sale1.saleId)).toBe(studentFareCents);
    expect(refundBySale.get(sale2.saleId)).toBe(fareCents);

    // Con 2 activos (lugares 2 y 3), pedir 4 más excede el máximo de 5 → TICKET_LIMIT_REACHED.
    const overLimit = await board()({ qr: qr3, ticketCount: 4 }, actor).catch((e) => e);
    expect(overLimit).toBeInstanceOf(BoardingError);
    expect((overLimit as BoardingError).code).toBe("TICKET_LIMIT_REACHED");
  });
});
