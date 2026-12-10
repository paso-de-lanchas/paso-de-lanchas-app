/**
 * Cierre de sesión en todos los dispositivos contra PostgreSQL de verdad (RF-038).
 * Requiere `docker compose up -d` y `npm run db:test:prepare`.
 *
 * No se borra el usuario al final: `audit_logs` es de solo inserción (inmutable).
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, describe, expect, it } from "vitest";

import { createSignOutEverywhere } from "@/application/auth/sign-out-everywhere";
import { verifyQr } from "@/application/qr/verify-qr";
import { buildQrPayload, timeStepAt } from "@/domain/qr/qr-payload";
import { PrismaClient } from "@/generated/prisma/client";
import { prismaSignOutEverywhereRepository } from "@/infrastructure/auth/prisma-auth-repositories";
import { createPrismaQrRepository } from "@/infrastructure/qr/prisma-qr-repository";
import { decryptSecret, encryptSecret } from "@/infrastructure/qr/secret-cipher";
import { codeForTimeStep, newSecret } from "@/infrastructure/qr/totp";

const url = process.env.DATABASE_URL_TEST;
const prisma = url ? new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) }) : null;

const run = `${Math.random().toString(36).slice(2, 6)}${Date.now().toString(36).slice(-6)}`;
const TEST_KEY = "clave-integracion-sign-out-everywhere-32chars";

describe.skipIf(!prisma)("cerrar sesión en todos los dispositivos en PostgreSQL (RF-038)", () => {
  const db = prisma!;

  afterAll(async () => {
    await db.$disconnect();
  });

  it("borra todas las sesiones y push, revoca la credencial QR y deja bitácora en una transacción", async () => {
    const fixedNow = new Date("2026-12-09T19:00:00.000Z");
    const expiresAt = new Date(fixedNow.getTime() + 24 * 60 * 60 * 1000);

    const user = await db.user.create({
      data: {
        email: `soall-${run}@pasolanchas.test`,
        fullName: "Pasajero Cerrar Todos",
        passwordHash: "test-hash",
        role: "PASSENGER",
        status: "ACTIVE",
      },
    });

    await db.session.createMany({
      data: [
        { userId: user.id, sessionToken: `tok-1-${run}`, expiresAt },
        { userId: user.id, sessionToken: `tok-2-${run}`, expiresAt },
      ],
    });

    const plainSecret = newSecret();
    const credential = await db.qrCredential.create({
      data: {
        userId: user.id,
        totpSecretEnc: Buffer.from(encryptSecret(plainSecret, TEST_KEY), "utf8"),
      },
    });

    await db.pushSubscription.create({
      data: {
        userId: user.id,
        endpoint: `https://push.example.test/sub/${run}`,
        keys: { p256dh: "k1", auth: "k2" },
      },
    });

    const signOutEverywhere = createSignOutEverywhere({
      repository: prismaSignOutEverywhereRepository(db),
      clock: { now: () => fixedNow },
    });

    const result = await signOutEverywhere({ userId: user.id, role: "PASSENGER" });

    expect(result).toEqual({ sessionsClosed: 2, credentialsRevoked: 1 });
    expect(await db.session.count({ where: { userId: user.id } })).toBe(0);
    expect(await db.pushSubscription.count({ where: { userId: user.id } })).toBe(0);

    const credentialAfter = await db.qrCredential.findUniqueOrThrow({
      where: { id: credential.id },
    });
    expect(credentialAfter.revokedAt).toEqual(fixedNow);

    const audits = await db.auditLog.findMany({
      where: { userId: user.id, action: "SIGNED_OUT_EVERYWHERE" },
    });
    expect(audits).toHaveLength(1);
    expect(audits[0]?.details).toEqual({ sessionsClosed: 2, credentialsRevoked: 1 });

    // El QR guardado sin internet en otro celular ahora se rechaza con REVOKED.
    const step = timeStepAt(fixedNow.getTime(), 30);
    const code = await codeForTimeStep(plainSecret, step, 30);
    const payload = buildQrPayload({ credentialId: credential.id, code });
    const verified = await verifyQr(payload, {
      repository: createPrismaQrRepository(db),
      decryptSecret: (stored) => decryptSecret(stored, TEST_KEY),
      codeFor: codeForTimeStep,
      now: () => fixedNow.getTime(),
      stepSeconds: 30,
    });
    expect(verified).toEqual({ valid: false, reason: "REVOKED" });
  });
});
