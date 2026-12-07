/**
 * SOLO PARA DESARROLLO Y DEMOS: deja la base de desarrollo lista con operación realista y
 * simula en vivo el GPS de las embarcaciones cruzando entre Coatzacoalcos y Villa Allende.
 *
 *   npm run dev:demo
 *
 * Camino más limpio para reiniciar todo antes de una demo:
 *   npm run db:reset
 *   npm run dev:demo
 *
 * NUNCA toca `audit_logs` (tabla inmutable de solo inserción) ni corre contra producción
 * ni contra la base de pruebas (puerto 5435).
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { config } from "dotenv";

import { createReturnDeparture } from "../src/application/departures/create-return-departure";
import { systemClock } from "../src/application/shared/ports";
import { createFinishTrip } from "../src/application/trips/finish-trip";
import { createRecordLocation } from "../src/application/trips/record-location";
import { createStartTrip } from "../src/application/trips/start-trip";
import { interpolateRoutePoint } from "../src/domain/map/crossing-route";
import { mexicoCityDayBounds } from "../src/domain/trips/trip-rules";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaDepartureRepository } from "../src/infrastructure/departures/prisma-departure-repository";
import { PrismaLocationStore } from "../src/infrastructure/trips/prisma-location-store";
import { PrismaTripRepository } from "../src/infrastructure/trips/prisma-trip-repository";

config({ path: ".env.local", quiet: true });
config({ quiet: true });

if (process.env.NODE_ENV === "production") {
  console.error("Este script no puede ejecutarse en producción.");
  process.exit(1);
}

const url = process.env.DATABASE_URL ?? "";
const parsedUrl = (() => {
  try {
    return new URL(url);
  } catch {
    return null;
  }
})();

if (!parsedUrl || !["localhost", "127.0.0.1", "db"].includes(parsedUrl.hostname)) {
  console.error("Este script solo corre contra la base local de Docker. No se cambió nada.");
  process.exit(1);
}

if (parsedUrl.port === "5435") {
  console.error(
    "DATABASE_URL apunta a la base de pruebas (5435). Usa la base de desarrollo (5434).",
  );
  process.exit(1);
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

const SEED_VESSEL_CODES = ["L-01", "L-02", "L-03", "L-04", "T-01", "T-02"];
const STEP_MS = 3_000;
const BOAT_CROSSING_MS = 45_000;
const FERRY_CROSSING_MS = 65_000;
const BOARDING_WAIT_MS = 18_000;

interface ActiveSimTrip {
  vesselId: string;
  vesselCode: string;
  vesselName: string;
  vesselKind: "BOAT" | "FERRY";
  driverId: string;
  departureId: string;
  originDockId: string;
  destinationDockId: string;
  phase: "IN_TRANSIT" | "BOARDING_WAIT";
  phaseStartedAt: number;
  crossingMs: number;
}

function jitter(): number {
  return (Math.random() - 0.5) * 0.00007;
}

async function cleanDemoData() {
  await prisma.tripLocation.deleteMany({});
  await prisma.waitlistEntry.deleteMany({});
  await prisma.incident.deleteMany({});
  await prisma.boarding.deleteMany({});
  await prisma.walletTransaction.deleteMany({ where: { saleId: { not: null } } });
  await prisma.walletTransaction.deleteMany({ where: { reason: "Recarga de demostración" } });
  await prisma.sale.deleteMany({});
  // Solo turnos sin movimientos: las recargas en efectivo de las pruebas apuntan a su turno
  // (FK Restrict) y no se borran aquí, así que esos turnos se conservan.
  await prisma.cashShift.deleteMany({ where: { transactions: { none: {} }, sales: { none: {} } } });
  await prisma.departureVehicleSpaceCapacity.deleteMany({});
  await prisma.departure.deleteMany({});
  await prisma.announcement.deleteMany({});
  await prisma.notification.deleteMany({});

  // Limpia embarcaciones creadas por pruebas e2e o simulaciones anteriores si no tienen referencias.
  try {
    await prisma.vessel.deleteMany({
      where: { code: { notIn: SEED_VESSEL_CODES } },
    });
  } catch {
    // Si alguna embarcación tiene referencias históricas, se conserva sin interrumpir la demo.
  }
}

async function seedAnnouncementsAndNotifications(adminId: string, passengerId: string) {
  const now = new Date();
  await prisma.announcement.createMany({
    data: [
      {
        title: "Lluvia ligera esta tarde",
        message:
          "Se esperan lluvias ligeras después de las 17:00. Lleva impermeable y aborda con precaución.",
        icon: "RAIN",
        startsAt: new Date(now.getTime() - 15 * 60_000),
        createdById: adminId,
      },
      {
        title: "Norte moderado en el río",
        message:
          "Rachas de viento moderado: puede haber pausas breves entre salidas mientras se asegura el atraque.",
        icon: "WIND",
        startsAt: new Date(now.getTime() - 45 * 60_000),
        createdById: adminId,
      },
      {
        title: "Horario de servicio: 6:00 a 22:00",
        message: "Operación continua todos los días en Coatzacoalcos y Villa Allende.",
        icon: "SCHEDULE",
        startsAt: new Date(now.getTime() - 2 * 60 * 60_000),
        createdById: adminId,
      },
    ],
  });

  await prisma.notification.createMany({
    data: [
      {
        userId: passengerId,
        type: "RECHARGE_CREDITED",
        title: "Recarga acreditada",
        body: "Se acreditaron $50.00 MXN (en taquilla) a tu monedero. Nuevo saldo: $100.00 MXN.",
        createdAt: new Date(now.getTime() - 20 * 60_000),
      },
      {
        userId: passengerId,
        type: "SERVICE_ANNOUNCEMENT",
        title: "Lluvia ligera esta tarde",
        body: "Se esperan lluvias ligeras después de las 17:00. Lleva impermeable y aborda con precaución.",
        createdAt: new Date(now.getTime() - 10 * 60_000),
      },
    ],
  });
}

async function ensureDemoScenario() {
  const [coa, val, adminCoa, adminVal, passenger, device, generalFare] = await Promise.all([
    prisma.dock.findUniqueOrThrow({ where: { code: "COA" } }),
    prisma.dock.findUniqueOrThrow({ where: { code: "VAL" } }),
    prisma.user.findUniqueOrThrow({ where: { email: "admin.coa@pasolanchas.test" } }),
    prisma.user.findUniqueOrThrow({ where: { email: "admin.val@pasolanchas.test" } }),
    prisma.user.findUniqueOrThrow({ where: { email: "pasajero@pasolanchas.test" } }),
    prisma.authorizedDevice.findFirstOrThrow({ where: { status: "APPROVED" } }),
    prisma.fare.findFirst({
      where: { vesselKind: "BOAT", category: "GENERAL", validTo: null },
      orderBy: { validFrom: "desc" },
    }),
  ]);

  const vessels = await prisma.vessel.findMany({
    where: { code: { in: ["L-01", "L-02", "T-01"] } },
    include: {
      drivers: { where: { unassignedAt: null }, take: 1 },
      vehicleCapacity: true,
    },
  });

  const vesselByCode = new Map(vessels.map((v) => [v.code, v]));
  const l01 = vesselByCode.get("L-01");
  const l02 = vesselByCode.get("L-02");
  const t01 = vesselByCode.get("T-01");

  if (!l01 || !l02 || !t01) {
    throw new Error(
      "Faltan embarcaciones del seed (L-01, L-02, T-01). Corre primero `npm run db:seed`.",
    );
  }

  const l01Driver = l01.drivers[0]?.driverId;
  const l02Driver = l02.drivers[0]?.driverId;
  const t01Driver = t01.drivers[0]?.driverId;

  if (!l01Driver || !l02Driver || !t01Driver) {
    throw new Error("Faltan choferes asignados en el seed. Corre primero `npm run db:seed`.");
  }

  // Asegura que las embarcaciones del seed queden "en uso" por sus choferes en la demo.
  const demoNow = new Date();
  for (const v of [l01, l02, t01]) {
    const assignment = v.drivers[0];
    if (assignment && !assignment.activeSince) {
      await prisma.vesselDriver.update({
        where: { id: assignment.id },
        data: { activeSince: demoNow },
      });
    }
  }

  await seedAnnouncementsAndNotifications(adminCoa.id, passenger.id);

  // Asegura datos realistas para Gestión: lancha en mantenimiento (L-04), lancha embargada (L-03),
  // horario semanal por muelle, historial de tarifas y una solicitud de descuento pendiente.
  const l04 = await prisma.vessel.upsert({
    where: { code: "L-04" },
    update: { status: "MAINTENANCE", color: "Gris", passengerCapacity: 40 },
    create: {
      code: "L-04",
      name: "Lancha 04 «Río Coatzacoalcos»",
      kind: "BOAT",
      registration: "VER-COA-004",
      color: "Gris",
      passengerCapacity: 40,
      status: "MAINTENANCE",
    },
  });
  const l04HistoryCount = await prisma.vesselStatusHistory.count({ where: { vesselId: l04.id } });
  if (l04HistoryCount === 0) {
    await prisma.vesselStatusHistory.create({
      data: {
        vesselId: l04.id,
        fromStatus: "ACTIVE",
        toStatus: "MAINTENANCE",
        reason: "Revisión preventiva de motor y propela",
        changedById: adminCoa.id,
      },
    });
  }

  const l03 = await prisma.vessel.findUnique({ where: { code: "L-03" } });
  if (l03) {
    if (l03.status !== "SEIZED") {
      await prisma.vessel.update({ where: { id: l03.id }, data: { status: "SEIZED" } });
    }
    const l03HistoryCount = await prisma.vesselStatusHistory.count({ where: { vesselId: l03.id } });
    if (l03HistoryCount === 0) {
      await prisma.vesselStatusHistory.create({
        data: {
          vesselId: l03.id,
          fromStatus: "ACTIVE",
          toStatus: "SEIZED",
          reason: "Embargo precautorio por trámite ante el SAT",
          changedById: adminCoa.id,
        },
      });
    }
  }

  for (const dock of [coa, val]) {
    for (let weekday = 0; weekday <= 6; weekday++) {
      const opensAt = new Date(`1970-01-01T${weekday === 0 ? "07:00" : "06:00"}:00.000Z`);
      const closesAt = new Date(
        `1970-01-01T${weekday === 0 || weekday === 6 ? "20:00" : "21:00"}:00.000Z`,
      );
      await prisma.serviceHour.upsert({
        where: { dockId_weekday: { dockId: dock.id, weekday } },
        update: {},
        create: { dockId: dock.id, weekday, opensAt, closesAt },
      });
    }
  }

  if (generalFare) {
    const boatGeneralCount = await prisma.fare.count({
      where: { vesselKind: "BOAT", category: "GENERAL" },
    });
    if (boatGeneralCount < 2) {
      const prevEnd = new Date(generalFare.validFrom.getTime() - 1000);
      const prevStart = new Date(prevEnd.getTime() - 180 * 24 * 60 * 60 * 1000);
      await prisma.fare.create({
        data: {
          vesselKind: "BOAT",
          category: "GENERAL",
          amount: "6.00",
          validFrom: prevStart,
          validTo: prevEnd,
          createdById: adminCoa.id,
        },
      });
    }
  }

  const hasPendingDiscount = await prisma.discountRequest.count({
    where: { status: "PENDING" },
  });
  if (hasPendingDiscount === 0) {
    const passengerPending = await prisma.discountRequest.count({
      where: { userId: passenger.id, status: "PENDING" },
    });
    if (passengerPending === 0) {
      await prisma.discountRequest.create({
        data: {
          userId: passenger.id,
          discountType: "STUDENT",
          credentialPhotoUrl: "credentials/demo-estudiante.jpg",
          status: "PENDING",
        },
      });
    }
  }

  // 1) L-01 abordando en Coatzacoalcos (28/40) con una venta de ejemplo
  const now = new Date();
  const depL01 = await prisma.departure.create({
    data: {
      vesselId: l01.id,
      vesselKind: "BOAT",
      driverId: l01Driver,
      originDockId: coa.id,
      destinationDockId: val.id,
      status: "BOARDING",
      passengerCapacity: l01.passengerCapacity,
      occupiedSeats: 28,
      arrivalConfirmedAt: new Date(now.getTime() - 5 * 60_000),
      arrivalConfirmedById: adminCoa.id,
      boardingStartedAt: new Date(now.getTime() - 4 * 60_000),
    },
  });

  if (generalFare) {
    // Turno de caja abierto para admin.coa con venta en efectivo y recarga de ejemplo
    // Solo puede haber un turno abierto por admin (cash_shifts_one_open_per_admin): si quedó uno
    // abierto (p. ej. de las pruebas), se reutiliza.
    const demoShift =
      (await prisma.cashShift.findFirst({ where: { adminId: adminCoa.id, closedAt: null } })) ??
      (await prisma.cashShift.create({
        data: {
          adminId: adminCoa.id,
          dockId: coa.id,
          deviceId: device.id,
          openedAt: new Date(now.getTime() - 2 * 60 * 60_000),
        },
      }));

    const passengerWallet = await prisma.wallet.findUnique({ where: { userId: passenger.id } });
    if (passengerWallet) {
      await prisma.walletTransaction.create({
        data: {
          walletId: passengerWallet.id,
          type: "TOPUP_CASH",
          amount: "50.00",
          balanceAfter: passengerWallet.balance,
          cashShiftId: demoShift.id,
          performedById: adminCoa.id,
          reason: "Recarga de demostración",
          createdAt: new Date(now.getTime() - 35 * 60_000),
        },
      });
    }

    const sale = await prisma.sale.create({
      data: {
        channel: "TICKET_OFFICE",
        registeredById: adminCoa.id,
        deviceId: device.id,
        cashShiftId: demoShift.id,
        paymentMethod: "CASH",
        ticketCount: 3,
        totalAmount: (Number(generalFare.amount) * 3).toFixed(2),
      },
    });
    await prisma.boarding.createMany({
      data: [1, 2, 3].map((seatNumber) => ({
        departureId: depL01.id,
        saleId: sale.id,
        seatNumber,
        fareId: generalFare.id,
        fareCategory: "GENERAL",
        amountCharged: generalFare.amount,
        ticketCode: `DEMO-${seatNumber.toString().padStart(4, "0")}`,
      })),
    });

    // Salidas finalizadas de días anteriores para poblar gráficas y comparaciones en /admin/reportes
    const studentFare = await prisma.fare.findFirst({
      where: { vesselKind: "BOAT", category: "STUDENT", validTo: null },
      orderBy: { validFrom: "desc" },
    });
    const historyDays = [
      { daysAgo: 2, hourOffsetMs: 14 * 60 * 60_000, seats: 6, cashCount: 2 },
      { daysAgo: 1, hourOffsetMs: 13 * 60 * 60_000, seats: 8, cashCount: 3 },
      { daysAgo: 0, hourOffsetMs: 2 * 60 * 60_000, seats: 5, cashCount: 2 },
    ];
    let histCounter = 1;
    for (const h of historyDays) {
      const baseTime = new Date(now.getTime() - h.daysAgo * 24 * 60 * 60_000 - h.hourOffsetMs);
      const histDep = await prisma.departure.create({
        data: {
          vesselId: l01.id,
          vesselKind: "BOAT",
          driverId: l01Driver,
          originDockId: coa.id,
          destinationDockId: val.id,
          status: "FINISHED",
          passengerCapacity: l01.passengerCapacity,
          occupiedSeats: h.seats,
          arrivalConfirmedAt: new Date(baseTime.getTime() - 15 * 60_000),
          arrivalConfirmedById: adminCoa.id,
          startRequestedAt: new Date(baseTime.getTime() - 60_000),
          startRequestedById: l01Driver,
          boardingStartedAt: new Date(baseTime.getTime() - 12 * 60_000),
          boardingClosedAt: new Date(baseTime.getTime() - 2 * 60_000),
          departedAt: baseTime,
          arrivedAt: new Date(baseTime.getTime() + 11 * 60_000),
          createdAt: baseTime,
        },
      });
      const cashSale = await prisma.sale.create({
        data: {
          channel: "TICKET_OFFICE",
          registeredById: adminCoa.id,
          deviceId: device.id,
          paymentMethod: "CASH",
          ticketCount: h.cashCount,
          totalAmount: (Number(generalFare.amount) * h.cashCount).toFixed(2),
          createdAt: baseTime,
        },
      });
      const qrCount = h.seats - h.cashCount;
      const qrFare = studentFare ?? generalFare;
      const qrSale = await prisma.sale.create({
        data: {
          channel: "QR_BALANCE",
          passengerId: passenger.id,
          registeredById: adminCoa.id,
          deviceId: device.id,
          paymentMethod: "BALANCE",
          ticketCount: qrCount,
          totalAmount: (Number(qrFare.amount) * qrCount).toFixed(2),
          createdAt: baseTime,
        },
      });
      await prisma.boarding.createMany({
        data: [
          ...Array.from({ length: h.cashCount }, (_, idx) => ({
            departureId: histDep.id,
            saleId: cashSale.id,
            seatNumber: idx + 1,
            fareId: generalFare.id,
            fareCategory: "GENERAL" as const,
            amountCharged: generalFare.amount,
            ticketCode: `HST-${String(histCounter++).padStart(4, "0")}`,
            createdAt: baseTime,
          })),
          ...Array.from({ length: qrCount }, (_, idx) => ({
            departureId: histDep.id,
            saleId: qrSale.id,
            passengerId: idx === 0 ? passenger.id : null,
            seatNumber: h.cashCount + idx + 1,
            fareId: qrFare.id,
            fareCategory: (studentFare ? "STUDENT" : "GENERAL") as "STUDENT" | "GENERAL",
            amountCharged: qrFare.amount,
            createdAt: baseTime,
          })),
        ],
      });
    }
  }

  // 2) L-02 lista para salir de Coatzacoalcos hacia Villa Allende (inicia viaje enseguida)
  const depL02 = await prisma.departure.create({
    data: {
      vesselId: l02.id,
      vesselKind: "BOAT",
      driverId: l02Driver,
      originDockId: coa.id,
      destinationDockId: val.id,
      status: "BOARDING_CLOSED",
      passengerCapacity: l02.passengerCapacity,
      occupiedSeats: 34,
      arrivalConfirmedAt: new Date(now.getTime() - 10 * 60_000),
      arrivalConfirmedById: adminCoa.id,
      startRequestedAt: new Date(now.getTime() - 5_000),
      startRequestedById: l02Driver,
      boardingStartedAt: new Date(now.getTime() - 9 * 60_000),
      boardingClosedAt: new Date(now.getTime() - 10_000),
    },
  });

  // 3) T-01 abordando en Villa Allende rumbo a Coatzacoalcos con vehículos a bordo
  const depT01 = await prisma.departure.create({
    data: {
      vesselId: t01.id,
      vesselKind: "FERRY",
      driverId: t01Driver,
      originDockId: val.id,
      destinationDockId: coa.id,
      status: "BOARDING",
      passengerCapacity: t01.passengerCapacity,
      occupiedSeats: 24,
      arrivalConfirmedAt: new Date(now.getTime() - 6 * 60_000),
      arrivalConfirmedById: adminVal.id,
      boardingStartedAt: new Date(now.getTime() - 5 * 60_000),
      vehicleCapacity: {
        create: t01.vehicleCapacity.map((vc) => ({
          space: vc.space,
          capacity: vc.capacity,
          occupied: vc.space === "CAR" ? Math.min(7, vc.capacity) : Math.min(4, vc.capacity),
        })),
      },
    },
  });

  // Viajes finalizados del día de hoy (en hora de México) para que "Mis viajes de hoy" en /chofer
  // siempre muestre datos realistas sin importar la hora a la que se corra `dev:demo`.
  const { start: todayStart } = mexicoCityDayBounds(now);
  const clampToday = (minutesAgo: number, durationMin: number) => {
    const arrived = new Date(
      Math.max(
        todayStart.getTime() + (durationMin + 2) * 60_000,
        now.getTime() - minutesAgo * 60_000,
      ),
    );
    const departed = new Date(arrived.getTime() - durationMin * 60_000);
    return { departed, arrived };
  };

  const todayDemoTrips = [
    {
      vesselId: l01.id,
      vesselKind: "BOAT" as const,
      driverId: l01Driver,
      originDockId: coa.id,
      destinationDockId: val.id,
      adminId: adminCoa.id,
      capacity: l01.passengerCapacity,
      seats: 34,
      ...clampToday(55, 10),
    },
    {
      vesselId: l01.id,
      vesselKind: "BOAT" as const,
      driverId: l01Driver,
      originDockId: val.id,
      destinationDockId: coa.id,
      adminId: adminVal.id,
      capacity: l01.passengerCapacity,
      seats: 29,
      ...clampToday(25, 11),
    },
    {
      vesselId: l02.id,
      vesselKind: "BOAT" as const,
      driverId: l02Driver,
      originDockId: val.id,
      destinationDockId: coa.id,
      adminId: adminVal.id,
      capacity: l02.passengerCapacity,
      seats: 31,
      ...clampToday(40, 9),
    },
    {
      vesselId: t01.id,
      vesselKind: "FERRY" as const,
      driverId: t01Driver,
      originDockId: coa.id,
      destinationDockId: val.id,
      adminId: adminCoa.id,
      capacity: t01.passengerCapacity,
      seats: 26,
      ...clampToday(35, 14),
    },
  ];

  await prisma.departure.createMany({
    data: todayDemoTrips.map((t) => ({
      vesselId: t.vesselId,
      vesselKind: t.vesselKind,
      driverId: t.driverId,
      arrivalConfirmedAt: new Date(t.departed.getTime() - 12 * 60_000),
      arrivalConfirmedById: t.adminId,
      startRequestedAt: new Date(t.departed.getTime() - 30_000),
      startRequestedById: t.driverId,
      startedById: t.adminId,
      finishedById: t.driverId,
      originDockId: t.originDockId,
      destinationDockId: t.destinationDockId,
      status: "FINISHED",
      passengerCapacity: t.capacity,
      occupiedSeats: t.seats,
      boardingStartedAt: new Date(t.departed.getTime() - 10 * 60_000),
      boardingClosedAt: new Date(t.departed.getTime() - 60_000),
      departedAt: t.departed,
      arrivedAt: t.arrived,
      createdAt: t.departed,
    })),
  });

  return {
    coa,
    val,
    adminByDockId: new Map<string, string>([
      [coa.id, adminCoa.id],
      [val.id, adminVal.id],
    ]),
    trips: [
      {
        vesselId: l02.id,
        vesselCode: l02.code,
        vesselName: l02.name,
        vesselKind: "BOAT" as const,
        driverId: l02Driver,
        departureId: depL02.id,
        originDockId: coa.id,
        destinationDockId: val.id,
        phase: "IN_TRANSIT" as const,
        phaseStartedAt: Date.now(),
        crossingMs: BOAT_CROSSING_MS,
      },
      {
        vesselId: t01.id,
        vesselCode: t01.code,
        vesselName: t01.name,
        vesselKind: "FERRY" as const,
        driverId: t01Driver,
        departureId: depT01.id,
        originDockId: val.id,
        destinationDockId: coa.id,
        phase: "BOARDING_WAIT" as const,
        phaseStartedAt: Date.now(),
        crossingMs: FERRY_CROSSING_MS,
      },
    ] as ActiveSimTrip[],
  };
}

async function main() {
  console.log("Limpiando datos de prueba anteriores en desarrollo…");
  await cleanDemoData();

  console.log("Cargando escenario realista (lanchas, transbordador, avisos y notificaciones)…");
  const { coa, adminByDockId, trips } = await ensureDemoScenario();

  const tripRepo = new PrismaTripRepository(prisma);
  const locationStore = new PrismaLocationStore(prisma);
  const departureRepo = new PrismaDepartureRepository(prisma);
  const startTrip = createStartTrip(tripRepo, systemClock);
  const recordLocation = createRecordLocation(tripRepo, locationStore, systemClock);
  const queueReturn = createReturnDeparture(departureRepo, systemClock);
  const finishTrip = createFinishTrip(tripRepo, queueReturn);

  // Inicia el primer cruce real (L-02) usando el caso de uso startTrip (confirmación del admin).
  await startTrip({
    departureId: trips[0].departureId,
    actor: {
      userId: adminByDockId.get(trips[0].originDockId)!,
      role: "ADMIN",
      dockId: trips[0].originDockId,
    },
  });
  trips[0].phaseStartedAt = Date.now();
  console.log(`En tránsito: ${trips[0].vesselName} (${trips[0].vesselCode})`);
  console.log("Simulando GPS en vivo cada 3 s… (Ctrl+C para detener limpiamente)");

  let stopping = false;
  const handleStop = () => {
    if (!stopping) {
      stopping = true;
      console.log("\nDeteniendo simulación de demo…");
    }
  };
  process.on("SIGINT", handleStop);
  process.on("SIGTERM", handleStop);

  while (!stopping) {
    const nowMs = Date.now();

    for (const sim of trips) {
      if (stopping) break;

      if (sim.phase === "BOARDING_WAIT") {
        if (nowMs - sim.phaseStartedAt >= BOARDING_WAIT_MS) {
          try {
            const adminId = adminByDockId.get(sim.originDockId)!;
            const current = await prisma.departure.findUnique({
              where: { id: sim.departureId },
              select: { status: true },
            });
            if (current?.status === "QUEUED") {
              const otherBoarding = await prisma.departure.findFirst({
                where: {
                  originDockId: sim.originDockId,
                  vesselKind: sim.vesselKind,
                  status: "BOARDING",
                },
                select: { id: true },
              });
              await prisma.departure.update({
                where: { id: sim.departureId },
                data: {
                  status: otherBoarding ? "BOARDING_CLOSED" : "BOARDING",
                  queuePosition: null,
                  occupiedSeats: sim.vesselKind === "FERRY" ? 26 : 30,
                  arrivalConfirmedAt: new Date(),
                  arrivalConfirmedById: adminId,
                  boardingStartedAt: new Date(),
                },
              });
            }
            await prisma.departure.update({
              where: { id: sim.departureId },
              data: {
                startRequestedAt: new Date(),
                startRequestedById: sim.driverId,
              },
            });
            await startTrip({
              departureId: sim.departureId,
              actor: { userId: adminId, role: "ADMIN", dockId: sim.originDockId },
            });
            sim.phase = "IN_TRANSIT";
            sim.phaseStartedAt = Date.now();
            console.log(`Zarpó ${sim.vesselName} (${sim.vesselCode})`);
          } catch (error) {
            console.warn(`No se pudo iniciar ${sim.vesselCode}:`, error);
          }
        }
        continue;
      }

      // Fase IN_TRANSIT: enviar ubicación real por recordLocation
      const progress = Math.min(1, (nowMs - sim.phaseStartedAt) / sim.crossingMs);
      const reverse = sim.originDockId !== coa.id;
      const point = interpolateRoutePoint(progress, reverse);
      const speedKmh = sim.vesselKind === "FERRY" ? 11.5 : 15.5;

      try {
        await recordLocation({
          driverId: sim.driverId,
          departureId: sim.departureId,
          points: [
            {
              latitude: Number((point.latitude + jitter()).toFixed(6)),
              longitude: Number((point.longitude + jitter()).toFixed(6)),
              accuracyMeters: 8,
              speedKmh,
              heading: point.heading,
              recordedAt: Date.now(),
            },
          ],
        });
      } catch (error) {
        console.warn(`Error enviando GPS de ${sim.vesselCode}:`, error);
      }

      if (progress >= 1) {
        try {
          const finished = await finishTrip({
            departureId: sim.departureId,
            actor: { userId: sim.driverId, role: "DRIVER" },
          });
          console.log(`Llegó ${sim.vesselName} → salida de regreso lista.`);

          const nextOrigin = sim.destinationDockId;
          const nextDest = sim.originDockId;
          sim.departureId = finished.returnDepartureId;
          sim.originDockId = nextOrigin;
          sim.destinationDockId = nextDest;
          sim.phase = "BOARDING_WAIT";
          sim.phaseStartedAt = Date.now();

          // Si no hay nadie abordando de ese tipo en el muelle de regreso, confirma llegada y abre abordaje.
          const returnAdminId = adminByDockId.get(nextOrigin)!;
          const otherBoarding = await prisma.departure.findFirst({
            where: {
              originDockId: nextOrigin,
              vesselKind: sim.vesselKind,
              status: "BOARDING",
            },
            select: { id: true },
          });
          if (!otherBoarding) {
            await prisma.departure.update({
              where: { id: sim.departureId },
              data: {
                status: "BOARDING",
                queuePosition: null,
                driverId: sim.driverId,
                occupiedSeats: sim.vesselKind === "FERRY" ? 18 : 22,
                arrivalConfirmedAt: new Date(),
                arrivalConfirmedById: returnAdminId,
                boardingStartedAt: new Date(),
              },
            });
          } else {
            await prisma.departure.update({
              where: { id: sim.departureId },
              data: {
                driverId: sim.driverId,
                arrivalConfirmedAt: new Date(),
                arrivalConfirmedById: returnAdminId,
              },
            });
          }
        } catch (error) {
          console.warn(`Error al terminar viaje de ${sim.vesselCode}:`, error);
        }
      }
    }

    if (!stopping) {
      await new Promise((resolve) => setTimeout(resolve, STEP_MS));
    }
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
