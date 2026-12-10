/**
 * Corte de caja y tablero del día (#70) contra PostgreSQL: el total coincide con los movimientos
 * del turno, el cierre guarda `closed_at`/`cash_total` con su bitácora y no se cierra dos veces.
 * Los datos quedan en la base de pruebas: la bitácora (solo inserción) referencia al admin y al equipo.
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createCloseCashShift, createGetDayDashboard } from "@/application/cash/cash-desk";
import { DomainError } from "@/domain/shared/domain-error";
import { PrismaClient } from "@/generated/prisma/client";
import { PrismaCashShiftRepository } from "@/infrastructure/cash/prisma-cash-shift-repository";

const url = process.env.DATABASE_URL_TEST;
const prisma = url ? new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) }) : null;

describe.skipIf(!prisma)("corte de caja en PostgreSQL", () => {
  const db = prisma!;
  const repo = new PrismaCashShiftRepository(db);
  const suffix = Date.now().toString(36);
  let adminId: string;
  let dockId: string;
  let shiftId: string;

  beforeAll(async () => {
    const dock = await db.dock.create({
      data: {
        code: `CJ${suffix}`.slice(0, 10),
        name: `Muelle caja ${suffix}`,
        latitude: "18",
        longitude: "-94",
      },
    });
    dockId = dock.id;
    const admin = await db.user.create({
      data: {
        email: `caja-admin-${suffix}@pasolanchas.test`,
        fullName: "Admin de caja",
        passwordHash: "x",
        role: "ADMIN",
        status: "ACTIVE",
        dockId,
      },
    });
    adminId = admin.id;
    const device = await db.authorizedDevice.create({
      data: {
        dockId,
        name: "Taquilla de pruebas",
        deviceTokenHash: `caja-${suffix}`,
        status: "APPROVED",
        requestedById: adminId,
      },
    });
    const shift = await db.cashShift.create({ data: { adminId, dockId, deviceId: device.id } });
    shiftId = shift.id;
    const otherShift = await db.cashShift.create({
      data: { adminId, dockId, deviceId: device.id, closedAt: new Date(), cashTotal: "0" },
    });

    // Recargas en efectivo: $100 + $50 en el turno.
    const passenger = await db.user.create({
      data: {
        email: `caja-pasajero-${suffix}@pasolanchas.test`,
        fullName: "Pasajero de caja",
        passwordHash: "x",
        role: "PASSENGER",
        status: "ACTIVE",
        wallet: { create: { balance: "150.00" } },
      },
      include: { wallet: true },
    });
    for (const [amount, after] of [
      ["100.00", "100.00"],
      ["50.00", "150.00"],
    ]) {
      await db.walletTransaction.create({
        data: {
          walletId: passenger.wallet!.id,
          type: "TOPUP_CASH",
          amount,
          balanceAfter: after,
          cashShiftId: shiftId,
          performedById: adminId,
        },
      });
    }

    // Una salida del muelle con 3 boletos de taquilla en efectivo ($10 c/u); uno cancelado.
    const vessel = await db.vessel.create({
      data: {
        code: `CJ${suffix.slice(-6)}`,
        name: "Lancha de caja",
        kind: "BOAT",
        registration: `REG-CJ-${suffix}`,
        passengerCapacity: 10,
      },
    });
    const other = await db.dock.create({
      data: {
        code: `CK${suffix}`.slice(0, 10),
        name: `Destino caja ${suffix}`,
        latitude: "18.1",
        longitude: "-94.1",
      },
    });
    const departure = await db.departure.create({
      data: {
        vesselKind: "BOAT",
        arrivalConfirmedAt: new Date(),
        vesselId: vessel.id,
        originDockId: dockId,
        destinationDockId: other.id,
        status: "FINISHED",
        passengerCapacity: 10,
        departedAt: new Date(),
        arrivedAt: new Date(),
      },
    });
    const fare = await db.fare.create({
      data: {
        vesselKind: "BOAT",
        category: "GENERAL",
        amount: "10.00",
        createdById: adminId,
        // Vigencia de 1 s en el pasado, distinta en cada corrida (las tarifas no se pueden encimar).
        validFrom: new Date(Date.UTC(1990, 0, 1) + (Date.now() % 1e10)),
        validTo: new Date(Date.UTC(1990, 0, 1) + (Date.now() % 1e10) + 1000),
      },
    });
    const sale = await db.sale.create({
      data: {
        channel: "TICKET_OFFICE",
        registeredById: adminId,
        deviceId: device.id,
        cashShiftId: shiftId,
        paymentMethod: "CASH",
        ticketCount: 3,
        totalAmount: "30.00",
      },
    });
    const cancelledAt = new Date();
    for (const [seat, status] of [
      [1, "BOARDED"],
      [2, "BOARDED"],
      [3, "CANCELLED"],
    ] as const) {
      await db.boarding.create({
        data: {
          departureId: departure.id,
          saleId: sale.id,
          seatNumber: seat,
          fareId: fare.id,
          fareCategory: "GENERAL",
          amountCharged: "10.00",
          status,
          ...(status === "CANCELLED"
            ? {
                cancelReason: "Cancelación de prueba",
                cancelledAt,
                cancelledById: adminId,
                refundMethod: "CASH" as const,
                refundedAmount: "10.00",
                refundCashShiftId: shiftId,
              }
            : {}),
        },
      });
    }
    // Una venta de otro turno no cuenta para este corte.
    await db.sale.create({
      data: {
        channel: "TICKET_OFFICE",
        registeredById: adminId,
        deviceId: device.id,
        cashShiftId: otherShift.id,
        paymentMethod: "CASH",
        ticketCount: 1,
        totalAmount: "10.00",
      },
    });
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("el corte del turno abierto coincide con los movimientos", async () => {
    const open = await repo.findOpenShift(adminId);
    expect(open?.id).toBe(shiftId);
    expect(open?.cut.cashTopUps).toMatchObject({ count: 2 });
    expect(open?.cut.cashTopUps.amount.toDecimalString()).toBe("150.00");
    expect(open?.cut.ticketSales.count).toBe(3);
    expect(open?.cut.ticketSales.amount.toDecimalString()).toBe("30.00");
    expect(open?.cut.cashRefunds.count).toBe(1);
    expect(open?.cut.total.toDecimalString()).toBe("170.00");
  });

  it("al cerrar guarda el total y la bitácora; no se cierra dos veces", async () => {
    const close = createCloseCashShift(repo);
    // Arqueo ciego: el admin declara lo que contó; si cuadra ($170.00), cierra directo.
    const closed = await close({ adminId, deviceId: null, countedCashCents: 17000 });
    expect(closed.status).toBe("CLOSED");
    if (closed.status !== "CLOSED") throw new Error("debía cerrar");
    expect(closed.shift.cut.total.toDecimalString()).toBe("170.00");

    const row = await db.cashShift.findUniqueOrThrow({ where: { id: shiftId } });
    expect(row.closedAt).not.toBeNull();
    expect(row.cashTotal?.toString()).toBe("170");
    expect(row.countedCash?.toString()).toBe("170");
    const audit = await db.auditLog.findFirst({
      where: { action: "CASH_SHIFT_CLOSED", entityId: shiftId },
    });
    expect(audit?.details).toMatchObject({ totalCents: 17000 });

    await expect(close({ adminId, deviceId: null, countedCashCents: 17000 })).rejects.toThrow(
      DomainError,
    );
    expect((await repo.findLastClosedShift(adminId))?.id).toBe(shiftId);
  });

  it("el tablero del día cuenta pasajeros, ingresos y viajes del muelle", async () => {
    const board = await createGetDayDashboard(repo)();
    const row = board.rows.find((r) => r.dockId === dockId);
    expect(row).toMatchObject({ passengers: 2, revenueCents: 2000, trips: 1 });
  });
});
