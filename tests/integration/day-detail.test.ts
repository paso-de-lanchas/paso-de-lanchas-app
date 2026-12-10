/**
 * Integración del detalle por día en PostgreSQL:
 * - Una venta en efectivo con 2 boletos y una venta con QR (saldo).
 * - Se cancela 1 boleto en efectivo con reembolso y 1 boleto con QR sin reembolso (abordaje cerrado).
 * - `getDayDetail` devuelve ambas compras con cobrado/devuelto/neto, sus totales cuadran
 *   exactamente con `generateReport` del mismo día y un admin de otro muelle no las ve.
 *
 * Reutiliza la tarifa vigente; no borra usuarios con bitácora; usa correos únicos.
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createCancelBoarding } from "@/application/boarding/cancel-boarding";
import { createCancelMyTickets } from "@/application/boarding/cancel-my-tickets";
import { createSellTickets } from "@/application/boarding/sell-tickets";
import { createGetDayDetail } from "@/application/reports/day-detail";
import { createGenerateReport } from "@/application/reports/generate-report";
import { formatMexicoDateKey } from "@/domain/reports/day-detail";
import { Money } from "@/domain/shared/money";
import { PrismaClient } from "@/generated/prisma/client";
import { cryptoTicketCodeGenerator } from "@/infrastructure/boarding/crypto-ticket-code-generator";
import { PrismaBoardingStore } from "@/infrastructure/boarding/prisma-boarding-store";
import { PrismaDayDetailRepository } from "@/infrastructure/reports/prisma-day-detail-repository";
import { PrismaReportRepository } from "@/infrastructure/reports/prisma-report-repository";

const url = process.env.DATABASE_URL_TEST;
const prisma = url ? new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) }) : null;
const run = `${Math.random().toString(36).slice(2, 6)}${Date.now().toString(36).slice(-5)}`;
let seq = 0;
const uniq = (prefix: string) => `${prefix}${++seq}${run}`.slice(0, 30);

describe.skipIf(!prisma)("detalle del día e ingresos en PostgreSQL", () => {
  const db = prisma!;
  let fareId = "";
  let fareCents = 0;

  async function createDock() {
    const code = uniq("DD").slice(0, 10);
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

  it("muestra ventas en efectivo y QR, cuadra con generateReport y aísla por muelle", async () => {
    const [dockA, dockB] = await Promise.all([createDock(), createDock()]);
    const staffA = await createAdminAndDevice(dockA.id, "dayA");

    // Salida 1 (BOARDING) en muelle A para venta en efectivo de 2 boletos y cancelación con reembolso.
    const vessel1 = await db.vessel.create({
      data: {
        code: uniq("L").slice(0, 10),
        name: `Lancha ${uniq("V")}`,
        kind: "BOAT",
        registration: uniq("MAT"),
        passengerCapacity: 10,
      },
    });
    const now = new Date();
    await db.departure.create({
      data: {
        vesselId: vessel1.id,
        vesselKind: "BOAT",
        originDockId: dockA.id,
        destinationDockId: dockB.id,
        status: "BOARDING",
        passengerCapacity: 10,
        occupiedSeats: 0,
        arrivalConfirmedAt: now,
        boardingStartedAt: now,
      },
    });

    const store = new PrismaBoardingStore(db);
    const sell = createSellTickets({ store, ticketCodes: cryptoTicketCodeGenerator });
    const cashSale = await sell(
      { tickets: [{ fareId }, { fareId }] },
      { adminId: staffA.admin.id, dockId: dockA.id, deviceId: staffA.device.id },
    );

    // Cancela 1 boleto de efectivo con reembolso.
    const cancelBoarding = createCancelBoarding({ store });
    await cancelBoarding(
      { boardingId: cashSale.tickets[0].boardingId, reason: "Desistió en taquilla" },
      { adminId: staffA.admin.id, dockId: dockA.id, deviceId: staffA.device.id },
    );

    // Salida 2 (BOARDING_CLOSED) en muelle A para venta con QR y cancelación sin reembolso.
    const vessel2 = await db.vessel.create({
      data: {
        code: uniq("L").slice(0, 10),
        name: `Lancha ${uniq("V")}`,
        kind: "BOAT",
        registration: uniq("MAT"),
        passengerCapacity: 10,
      },
    });
    const closedDep = await db.departure.create({
      data: {
        vesselId: vessel2.id,
        vesselKind: "BOAT",
        originDockId: dockA.id,
        destinationDockId: dockB.id,
        status: "BOARDING_CLOSED",
        passengerCapacity: 10,
        occupiedSeats: 1,
        arrivalConfirmedAt: now,
        boardingStartedAt: now,
        boardingClosedAt: now,
      },
    });

    const passenger = await db.user.create({
      data: {
        email: `${uniq("pasqr")}@pasolanchas.test`,
        fullName: "Pasajero QR Día",
        passwordHash: "test-hash",
        role: "PASSENGER",
        status: "ACTIVE",
        wallet: { create: { balance: "50.00" } },
      },
    });

    const qrSale = await db.sale.create({
      data: {
        channel: "QR_BALANCE",
        passengerId: passenger.id,
        registeredById: staffA.admin.id,
        deviceId: staffA.device.id,
        paymentMethod: "BALANCE",
        ticketCount: 1,
        totalAmount: Money.fromCents(fareCents).toDecimalString(),
      },
    });
    await db.boarding.create({
      data: {
        departureId: closedDep.id,
        saleId: qrSale.id,
        passengerId: passenger.id,
        seatNumber: 1,
        fareId,
        fareCategory: "GENERAL",
        amountCharged: Money.fromCents(fareCents).toDecimalString(),
        status: "BOARDED",
      },
    });

    // Pasajero cancela su boleto con abordaje cerrado -> sin reembolso (NONE / 0).
    const cancelMyTickets = createCancelMyTickets({ store });
    await cancelMyTickets({ saleId: qrSale.id, count: 1 }, passenger.id);

    const todayKey = formatMexicoDateKey(new Date());
    const getDayDetail = createGetDayDetail(new PrismaDayDetailRepository(db));
    const generateReport = createGenerateReport(new PrismaReportRepository(db));

    const [detailA, reportA, detailOtherDock] = await Promise.all([
      getDayDetail(
        todayKey,
        { muelle: dockA.id },
        { role: "SUPERADMIN", dockId: null, area: null },
      ),
      generateReport({ preset: "today", dockId: dockA.id }, { role: "SUPERADMIN", dockId: null }),
      // Admin de dockB intenta consultar dockA por query param -> el servidor fuerza dockB.
      getDayDetail(todayKey, { muelle: dockA.id }, { role: "ADMIN", dockId: dockB.id, area: null }),
    ]);

    // 2 compras en dockA: la de QR (más reciente arriba) y la de efectivo (2 boletos).
    expect(detailA.salesTotal).toBe(2);
    expect(detailA.sales[0].id).toBe(qrSale.id);
    expect(detailA.sales[0].passengerDisplay).toBe("Pasajero QR Día");
    expect(detailA.sales[0].chargedCents).toBe(fareCents);
    expect(detailA.sales[0].refundedCents).toBe(0);
    expect(detailA.sales[0].netCents).toBe(fareCents);
    expect(detailA.sales[0].refundMethodSummary).toBe("Sin devolución");

    expect(detailA.sales[1].id).toBe(cashSale.saleId);
    expect(detailA.sales[1].passengerDisplay).toBe("Venta en taquilla sin cuenta");
    expect(detailA.sales[1].chargedCents).toBe(fareCents * 2);
    expect(detailA.sales[1].refundedCents).toBe(fareCents);
    expect(detailA.sales[1].netCents).toBe(fareCents);
    expect(detailA.sales[1].refundMethodSummary).toBe("Efectivo");

    // Cuadre exacto entre detalle del día y generateReport del mismo día y muelle:
    const reportDayRow = reportA.byDay.find((d) => d.dateKey === todayKey);
    expect(reportDayRow).toBeDefined();
    expect(detailA.totals.grossRevenueCents).toBe(fareCents * 3);
    expect(detailA.totals.refundsCents).toBe(fareCents);
    expect(detailA.totals.netRevenueCents).toBe(fareCents * 2);
    expect(detailA.totals.grossRevenueCents).toBe(reportA.kpis.grossRevenueCents);
    expect(detailA.totals.refundsCents).toBe(reportA.kpis.refundsCents);
    expect(detailA.totals.netRevenueCents).toBe(reportA.kpis.revenueCents);
    expect(detailA.totals.grossRevenueCents).toBe(reportDayRow!.grossRevenueCents);
    expect(detailA.totals.refundsCents).toBe(reportDayRow!.refundsCents);
    expect(detailA.totals.netRevenueCents).toBe(reportDayRow!.totalRevenueCents);

    // El admin de dockB no ve las compras de dockA.
    expect(detailOtherDock.scope.dockId).toBe(dockB.id);
    expect(detailOtherDock.salesTotal).toBe(0);
    expect(detailOtherDock.totals.grossRevenueCents).toBe(0);
  });
});
