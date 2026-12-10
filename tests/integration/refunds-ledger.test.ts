/**
 * Registro de devoluciones en PostgreSQL (dinero congruente):
 * 1. Venta en efectivo en turno A, cancelación en taquilla por otro admin en turno B →
 *    la devolución resta del turno B, no del A, y llena los campos nuevos.
 * 2. Cancelación desde la app con abordaje cerrado → NONE / 0; el reporte no la cuenta
 *    como devolución y el ingreso neto la incluye.
 * 3. Cancelación de una salida con boletos de saldo → BALANCE con monto reembolsado.
 * 4. Restricciones CHECK de la migración rechazan CANCELLED sin refund_method y
 *    refunded_amount mayor que amount_charged.
 *
 * No se borran usuarios con bitácora (audit_logs es solo inserción) y se reutiliza la
 * tarifa vigente (la base impide tarifas traslapadas).
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createCancelBoarding } from "@/application/boarding/cancel-boarding";
import { createCancelMyTickets } from "@/application/boarding/cancel-my-tickets";
import { createSellTickets } from "@/application/boarding/sell-tickets";
import { createCancelDeparture } from "@/application/departures/cancel-departure";
import { createGenerateReport } from "@/application/reports/generate-report";
import { Money } from "@/domain/shared/money";
import { PrismaClient } from "@/generated/prisma/client";
import { prismaAuditLogger } from "@/infrastructure/audit/prisma-audit-logger";
import { cryptoTicketCodeGenerator } from "@/infrastructure/boarding/crypto-ticket-code-generator";
import { PrismaBoardingStore } from "@/infrastructure/boarding/prisma-boarding-store";
import { PrismaCashShiftRepository } from "@/infrastructure/cash/prisma-cash-shift-repository";
import { PrismaDepartureRepository } from "@/infrastructure/departures/prisma-departure-repository";
import { PrismaReportRepository } from "@/infrastructure/reports/prisma-report-repository";

const url = process.env.DATABASE_URL_TEST;
const prisma = url ? new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) }) : null;
const run = `${Math.random().toString(36).slice(2, 6)}${Date.now().toString(36).slice(-5)}`;
let seq = 0;
const uniq = (prefix: string) => `${prefix}${++seq}${run}`.slice(0, 30);

describe.skipIf(!prisma)("registro de devoluciones en PostgreSQL", () => {
  const db = prisma!;
  let fareId = "";
  let fareCents = 0;

  async function createDock() {
    const code = uniq("D").slice(0, 10);
    return db.dock.create({
      data: { code, name: `Muelle ${code}`, latitude: "18.1", longitude: "-94.4" },
    });
  }

  async function createAdminAndDevice(dockId: string, label: string) {
    const admin = await db.user.create({
      data: {
        email: `${uniq(label)}@pasolanchas.test`,
        fullName: `Admin ${label}`,
        passwordHash: "test-hash",
        role: "ADMIN",
        status: "ACTIVE",
        dockId,
      },
    });
    const device = await db.authorizedDevice.create({
      data: {
        dockId,
        name: `Equipo ${label}`,
        deviceTokenHash: uniq(`dev${label}`),
        status: "APPROVED",
        requestedById: admin.id,
        approvedById: admin.id,
        approvedAt: new Date(),
      },
    });
    return { admin, device };
  }

  async function createDeparture(
    originDockId: string,
    destinationDockId: string,
    status: "BOARDING" | "BOARDING_CLOSED" = "BOARDING",
    occupiedSeats = 0,
  ) {
    const vessel = await db.vessel.create({
      data: {
        code: uniq("L").slice(0, 10),
        name: `Lancha ${uniq("V")}`,
        kind: "BOAT",
        registration: uniq("MAT"),
        passengerCapacity: 10,
      },
    });
    const now = new Date();
    return db.departure.create({
      data: {
        vesselId: vessel.id,
        vesselKind: "BOAT",
        originDockId,
        destinationDockId,
        status,
        passengerCapacity: 10,
        occupiedSeats,
        arrivalConfirmedAt: now,
        boardingStartedAt: now,
        ...(status === "BOARDING_CLOSED" ? { boardingClosedAt: now } : {}),
      },
    });
  }

  beforeAll(async () => {
    await db.systemSetting.upsert({
      where: { key: "max_tickets_per_sale" },
      update: { value: 5 },
      create: { key: "max_tickets_per_sale", value: 5 },
    });

    const now = new Date();
    const currentFare = await db.fare.findFirst({
      where: {
        vesselKind: "BOAT",
        category: "GENERAL",
        vehicleTypeId: null,
        validFrom: { lte: now },
        OR: [{ validTo: null }, { validTo: { gt: now } }],
      },
    });
    if (currentFare) {
      fareId = currentFare.id;
      fareCents = Money.fromPesos(currentFare.amount).cents;
    } else {
      const creator = await db.user.create({
        data: {
          email: `${uniq("fare")}@pasolanchas.test`,
          fullName: "Creador tarifa",
          passwordHash: "test-hash",
          role: "ADMIN",
          status: "ACTIVE",
        },
      });
      const created = await db.fare.create({
        data: {
          vesselKind: "BOAT",
          category: "GENERAL",
          amount: "10.00",
          validFrom: new Date(now.getTime() - 60_000),
          createdById: creator.id,
        },
      });
      fareId = created.id;
      fareCents = 1000;
    }
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("1) venta en efectivo en turno A y cancelación por admin B resta del turno B, no del A", async () => {
    const [originDock, destDock] = await Promise.all([createDock(), createDock()]);
    const [staffA, staffB] = await Promise.all([
      createAdminAndDevice(originDock.id, "admA"),
      createAdminAndDevice(originDock.id, "admB"),
    ]);
    await createDeparture(originDock.id, destDock.id, "BOARDING", 0);

    const store = new PrismaBoardingStore(db);
    const sell = createSellTickets({ store, ticketCodes: cryptoTicketCodeGenerator });
    const saleResult = await sell(
      { tickets: [{ fareId }, { fareId }] },
      { adminId: staffA.admin.id, dockId: originDock.id, deviceId: staffA.device.id },
    );

    // Admin B cancela 1 boleto en efectivo mientras la lancha sigue abordando.
    const cancel = createCancelBoarding({ store });
    const cancelledId = saleResult.tickets[0].boardingId;
    const cancelResult = await cancel(
      { boardingId: cancelledId, reason: "Pasajero desistió en muelle" },
      { adminId: staffB.admin.id, dockId: originDock.id, deviceId: staffB.device.id },
    );

    expect(cancelResult.refundMethod).toBe("CASH");
    expect(cancelResult.refundedAmountCents).toBe(fareCents);

    const cashRepo = new PrismaCashShiftRepository(db);
    const [shiftA, shiftB, cancelledBoarding] = await Promise.all([
      cashRepo.findOpenShift(staffA.admin.id),
      cashRepo.findOpenShift(staffB.admin.id),
      db.boarding.findUniqueOrThrow({ where: { id: cancelledId } }),
    ]);

    expect(shiftA).not.toBeNull();
    expect(shiftB).not.toBeNull();
    expect(shiftA!.id).not.toBe(shiftB!.id);

    // Turno A: vendió 2 boletos y entregó 0 devoluciones.
    expect(shiftA!.cut.ticketSales.count).toBe(2);
    expect(shiftA!.cut.ticketSales.amount.cents).toBe(fareCents * 2);
    expect(shiftA!.cut.cashRefunds.count).toBe(0);
    expect(shiftA!.cut.cashRefunds.amount.cents).toBe(0);
    expect(shiftA!.cut.total.cents).toBe(fareCents * 2);

    // Turno B: vendió 0 boletos y entregó 1 devolución en efectivo.
    expect(shiftB!.cut.ticketSales.count).toBe(0);
    expect(shiftB!.cut.cashRefunds.count).toBe(1);
    expect(shiftB!.cut.cashRefunds.amount.cents).toBe(fareCents);
    expect(shiftB!.cut.total.cents).toBe(-fareCents);
    expect(shiftB!.recentMovements?.some((m) => m.kind === "CASH_REFUND")).toBe(true);

    // Campos nuevos llenos en boardings.
    expect(cancelledBoarding.status).toBe("CANCELLED");
    expect(cancelledBoarding.cancelledAt).toBeInstanceOf(Date);
    expect(cancelledBoarding.cancelledById).toBe(staffB.admin.id);
    expect(cancelledBoarding.refundMethod).toBe("CASH");
    expect(Money.fromPesos(cancelledBoarding.refundedAmount!).cents).toBe(fareCents);
    expect(cancelledBoarding.refundCashShiftId).toBe(shiftB!.id);
  });

  it("2) cancelación desde la app con abordaje cerrado guarda NONE/0 y el reporte no la resta del ingreso neto", async () => {
    const [originDock, destDock] = await Promise.all([createDock(), createDock()]);
    const staff = await createAdminAndDevice(originDock.id, "appC");
    const departure = await createDeparture(originDock.id, destDock.id, "BOARDING_CLOSED", 1);

    const passenger = await db.user.create({
      data: {
        email: `${uniq("pas")}@pasolanchas.test`,
        fullName: "Pasajero cerrado",
        passwordHash: "test-hash",
        role: "PASSENGER",
        status: "ACTIVE",
        wallet: { create: { balance: "50.00" } },
      },
    });

    const sale = await db.sale.create({
      data: {
        channel: "QR_BALANCE",
        passengerId: passenger.id,
        registeredById: staff.admin.id,
        deviceId: staff.device.id,
        paymentMethod: "BALANCE",
        ticketCount: 1,
        totalAmount: Money.fromCents(fareCents).toDecimalString(),
      },
    });
    const boarding = await db.boarding.create({
      data: {
        departureId: departure.id,
        saleId: sale.id,
        passengerId: passenger.id,
        seatNumber: 1,
        fareId,
        fareCategory: "GENERAL",
        amountCharged: Money.fromCents(fareCents).toDecimalString(),
        status: "BOARDED",
      },
    });

    const cancelMyTickets = createCancelMyTickets({ store: new PrismaBoardingStore(db) });
    const result = await cancelMyTickets({ saleId: sale.id, count: 1 }, passenger.id);

    expect(result.cancelledCount).toBe(1);
    expect(result.refundCents).toBe(0);

    const updated = await db.boarding.findUniqueOrThrow({ where: { id: boarding.id } });
    expect(updated.status).toBe("CANCELLED");
    expect(updated.cancelledAt).toBeInstanceOf(Date);
    expect(updated.cancelledById).toBe(passenger.id);
    expect(updated.refundMethod).toBe("NONE");
    expect(Money.fromPesos(updated.refundedAmount!).cents).toBe(0);
    expect(updated.refundCashShiftId).toBeNull();

    const report = await createGenerateReport(new PrismaReportRepository(db))(
      { preset: "today", dockId: originDock.id },
      { role: "SUPERADMIN", dockId: null },
    );
    expect(report.kpis.grossRevenueCents).toBe(fareCents);
    expect(report.kpis.refundsCents).toBe(0);
    expect(report.kpis.revenueCents).toBe(fareCents);
    expect(report.kpis.cancelledWithoutRefundCount).toBe(1);
    expect(report.kpis.cancelledWithoutRefundCents).toBe(fareCents);
  });

  it("3) cancelar una salida con boletos de saldo registra BALANCE y el monto reembolsado", async () => {
    const [originDock, destDock] = await Promise.all([createDock(), createDock()]);
    const staff = await createAdminAndDevice(originDock.id, "depC");
    const departure = await createDeparture(originDock.id, destDock.id, "BOARDING", 1);

    const passenger = await db.user.create({
      data: {
        email: `${uniq("depPas")}@pasolanchas.test`,
        fullName: "Pasajero salida cancelada",
        passwordHash: "test-hash",
        role: "PASSENGER",
        status: "ACTIVE",
        wallet: { create: { balance: "20.00" } },
      },
      include: { wallet: true },
    });

    const sale = await db.sale.create({
      data: {
        channel: "QR_BALANCE",
        passengerId: passenger.id,
        registeredById: staff.admin.id,
        deviceId: staff.device.id,
        paymentMethod: "BALANCE",
        ticketCount: 1,
        totalAmount: Money.fromCents(fareCents).toDecimalString(),
      },
    });
    const boarding = await db.boarding.create({
      data: {
        departureId: departure.id,
        saleId: sale.id,
        passengerId: passenger.id,
        seatNumber: 1,
        fareId,
        fareCategory: "GENERAL",
        amountCharged: Money.fromCents(fareCents).toDecimalString(),
        status: "BOARDED",
      },
    });

    const cancelDeparture = createCancelDeparture(
      new PrismaDepartureRepository(db),
      { now: () => new Date() },
      prismaAuditLogger(db),
    );
    const res = await cancelDeparture({
      departureId: departure.id,
      cancelReason: "Falla mecánica menor",
      actorUserId: staff.admin.id,
      actorDockId: originDock.id,
      actorDeviceId: staff.device.id,
    });

    expect(res.refundedBalanceCount).toBe(1);

    const [updatedBoarding, updatedWallet] = await Promise.all([
      db.boarding.findUniqueOrThrow({ where: { id: boarding.id } }),
      db.wallet.findUniqueOrThrow({ where: { userId: passenger.id } }),
    ]);

    expect(updatedBoarding.status).toBe("CANCELLED");
    expect(updatedBoarding.cancelledAt).toBeInstanceOf(Date);
    expect(updatedBoarding.cancelledById).toBe(staff.admin.id);
    expect(updatedBoarding.refundMethod).toBe("BALANCE");
    expect(Money.fromPesos(updatedBoarding.refundedAmount!).cents).toBe(fareCents);
    expect(updatedBoarding.refundCashShiftId).toBeNull();
    expect(Money.fromPesos(updatedWallet.balance).cents).toBe(2000 + fareCents);
  });

  it("4) los CHECK de la migración rechazan CANCELLED sin refund_method y refunded_amount > amount_charged", async () => {
    const [originDock, destDock] = await Promise.all([createDock(), createDock()]);
    const staff = await createAdminAndDevice(originDock.id, "chk");
    const departure = await createDeparture(originDock.id, destDock.id, "BOARDING", 0);

    const sale = await db.sale.create({
      data: {
        channel: "TICKET_OFFICE",
        registeredById: staff.admin.id,
        deviceId: staff.device.id,
        paymentMethod: "CASH",
        ticketCount: 1,
        totalAmount: "10.00",
      },
    });

    // CANCELLED sin refund_method ni cancelled_at debe ser rechazado por boardings_cancelled_refund_required.
    await expect(
      db.boarding.create({
        data: {
          departureId: departure.id,
          saleId: sale.id,
          seatNumber: 1,
          fareId,
          fareCategory: "GENERAL",
          amountCharged: "10.00",
          status: "CANCELLED",
        },
      }),
    ).rejects.toThrow(/boardings_cancelled_refund_required/i);

    // refunded_amount mayor que amount_charged debe ser rechazado por boardings_refunded_amount_range.
    await expect(
      db.boarding.create({
        data: {
          departureId: departure.id,
          saleId: sale.id,
          seatNumber: 2,
          fareId,
          fareCategory: "GENERAL",
          amountCharged: "10.00",
          status: "CANCELLED",
          cancelledAt: new Date(),
          refundMethod: "CASH",
          refundedAmount: "15.00",
        },
      }),
    ).rejects.toThrow(/boardings_refunded_amount_range/i);

    // refund_method = 'NONE' con refunded_amount > 0 debe ser rechazado por boardings_refund_none_zero.
    await expect(
      db.boarding.create({
        data: {
          departureId: departure.id,
          saleId: sale.id,
          seatNumber: 3,
          fareId,
          fareCategory: "GENERAL",
          amountCharged: "10.00",
          status: "CANCELLED",
          cancelledAt: new Date(),
          refundMethod: "NONE",
          refundedAmount: "5.00",
        },
      }),
    ).rejects.toThrow(/boardings_refund_none_zero/i);
  });
});
