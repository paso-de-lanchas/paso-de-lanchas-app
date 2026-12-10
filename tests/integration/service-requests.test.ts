/**
 * Prueba de integración contra la base de pruebas (puerto 5435) para solicitudes de servicio
 * entre muelles (ADR 0006): aceptar una solicitud aplica overrides en ambos muelles en una sola
 * transacción y bloquea doble respuesta concurrente.
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createRequestServiceChange } from "@/application/schedule/request-service-change";
import { createRespondServiceChangeRequest } from "@/application/schedule/respond-service-change-request";
import { PrismaClient } from "@/generated/prisma/client";
import { PrismaServiceRequestRepository } from "@/infrastructure/schedule/prisma-service-request-repository";

const url = process.env.DATABASE_URL_TEST;
const prisma = url ? new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) }) : null;

describe.skipIf(!prisma)("solicitudes de servicio entre muelles (integración PostgreSQL)", () => {
  const db = prisma!;
  const createdDockIds: string[] = [];
  const createdRequestIds: string[] = [];
  let dockAId: string;
  let dockBId: string;
  let adminAId: string;
  let adminBId: string;

  beforeAll(async () => {
    const suffix = `${Date.now()}-${process.pid}`;
    const existingDocks = await db.dock.findMany({
      orderBy: { code: "asc" },
      select: { id: true },
    });

    if (existingDocks.length >= 2) {
      dockAId = existingDocks[0]!.id;
      dockBId = existingDocks[1]!.id;
    } else {
      const dockA = await db.dock.create({
        data: {
          code: `TA${String(Date.now()).slice(-4)}`,
          name: "Muelle Prueba A",
          latitude: "18.145843",
          longitude: "-94.410690",
        },
        select: { id: true },
      });
      const dockB = await db.dock.create({
        data: {
          code: `TB${String(Date.now()).slice(-4)}`,
          name: "Muelle Prueba B",
          latitude: "18.149288",
          longitude: "-94.406965",
        },
        select: { id: true },
      });
      dockAId = dockA.id;
      dockBId = dockB.id;
      createdDockIds.push(dockA.id, dockB.id);
    }

    const [adminA, adminB] = await Promise.all([
      db.user.create({
        data: {
          email: `srv-req-a-${suffix}@pasolanchas.test`,
          fullName: "Admin Prueba A",
          passwordHash: "x",
          role: "ADMIN",
          status: "ACTIVE",
          dockId: dockAId,
        },
        select: { id: true },
      }),
      db.user.create({
        data: {
          email: `srv-req-b-${suffix}@pasolanchas.test`,
          fullName: "Admin Prueba B",
          passwordHash: "x",
          role: "ADMIN",
          status: "ACTIVE",
          dockId: dockBId,
        },
        select: { id: true },
      }),
    ]);

    adminAId = adminA.id;
    adminBId = adminB.id;
  });

  afterAll(async () => {
    await db.dockServiceOverride.deleteMany({
      where: { createdById: { in: [adminAId, adminBId] } },
    });
    if (createdRequestIds.length > 0) {
      await db.dockServiceRequest.deleteMany({
        where: { id: { in: createdRequestIds } },
      });
    }
    if (createdDockIds.length > 0) {
      await db.dock.deleteMany({
        where: { id: { in: createdDockIds } },
      });
    }
    await db.$disconnect();
  });

  it("al aceptar una solicitud EXTRA_ON crea overrides activos en ambos muelles", async () => {
    const now = new Date();
    const endsAt = new Date(now.getTime() + 2 * 60 * 60 * 1000);
    const fixedClock = { now: () => now };
    const repo = new PrismaServiceRequestRepository(db);
    const requestChange = createRequestServiceChange(repo, fixedClock);
    const respondChange = createRespondServiceChangeRequest(repo, fixedClock);

    const request = await requestChange({
      kind: "EXTRA_ON",
      reason: "Prueba de integración servicio extraordinario",
      extraEndsAt: endsAt,
      actorUserId: adminAId,
      actorDockId: dockAId,
    });
    createdRequestIds.push(request.id);

    expect(request.status).toBe("PENDING");
    expect(request.targetDockId).toBe(dockBId);

    const accepted = await respondChange({
      requestId: request.id,
      accept: true,
      actorUserId: adminBId,
      actorDockId: dockBId,
    });

    expect(accepted.request.status).toBe("ACCEPTED");
    expect(accepted.appliedDockIds).toContain(dockAId);
    expect(accepted.appliedDockIds).toContain(dockBId);

    const activeOverrides = await db.dockServiceOverride.findMany({
      where: {
        createdById: adminBId,
        type: "EXTRA_SERVICE",
        dockId: { in: [dockAId, dockBId] },
        startsAt: { lte: now },
        OR: [{ endsAt: null }, { endsAt: { gt: now } }],
      },
    });

    const overrideDockIds = new Set(activeOverrides.map((o) => o.dockId));
    expect(overrideDockIds.has(dockAId)).toBe(true);
    expect(overrideDockIds.has(dockBId)).toBe(true);
  });

  it("impide responder dos veces en paralelo la misma solicitud", async () => {
    const now = new Date();
    const fixedClock = { now: () => now };
    const repo = new PrismaServiceRequestRepository(db);
    const requestChange = createRequestServiceChange(repo, fixedClock);
    const respondChange = createRespondServiceChangeRequest(repo, fixedClock);

    // No depende de la prueba anterior: suspende o reanuda según el estado actual del muelle.
    const activeSuspension = await db.dockServiceOverride.findFirst({
      where: {
        dockId: dockAId,
        type: "SUSPENSION",
        startsAt: { lte: now },
        OR: [{ endsAt: null }, { endsAt: { gt: now } }],
      },
      select: { id: true },
    });
    const request = await requestChange({
      kind: activeSuspension ? "RESUME" : "SUSPEND",
      reason: "Prueba concurrente de respuesta doble",
      actorUserId: adminAId,
      actorDockId: dockAId,
    });
    createdRequestIds.push(request.id);

    const results = await Promise.allSettled([
      respondChange({
        requestId: request.id,
        accept: false,
        responseReason: "Primer rechazo",
        actorUserId: adminBId,
        actorDockId: dockBId,
      }),
      respondChange({
        requestId: request.id,
        accept: false,
        responseReason: "Segundo rechazo",
        actorUserId: adminBId,
        actorDockId: dockBId,
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
  });
});
