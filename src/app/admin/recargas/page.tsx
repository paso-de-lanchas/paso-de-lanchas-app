import type { Metadata } from "next";
import { Suspense } from "react";

import { createGetTopUpLimits } from "@/application/wallet/get-top-up-limits";
import {
  SkeletonCard,
  SkeletonForm,
  SkeletonHeader,
  SkeletonRegion,
} from "@/components/ui/skeleton";
import { Money } from "@/domain/shared/money";
import { prisma } from "@/infrastructure/db/prisma";
import { PrismaWalletRepository } from "@/infrastructure/wallet/prisma-wallet-repository";
import { requireRole } from "@/lib/auth/require-role";

import { WalletManager, type RecentTopUpItem } from "./wallet-manager";

export const metadata: Metadata = { title: "Recargas en efectivo y ajustes" };

async function listRecentShiftTopUps(adminId: string): Promise<RecentTopUpItem[]> {
  const openShift = await prisma.cashShift.findFirst({
    where: { adminId, closedAt: null },
    select: { id: true },
  });

  const rows = await prisma.walletTransaction.findMany({
    where: openShift
      ? { cashShiftId: openShift.id, type: "TOPUP_CASH" }
      : { performedById: adminId, type: "TOPUP_CASH" },
    orderBy: { createdAt: "desc" },
    take: 8,
    select: {
      id: true,
      amount: true,
      createdAt: true,
      wallet: { select: { user: { select: { fullName: true } } } },
    },
  });

  return rows.map((row) => ({
    id: row.id,
    passengerName: row.wallet.user.fullName,
    amountCents: Money.fromPesos(row.amount).cents,
    createdAt: row.createdAt.toISOString(),
  }));
}

async function AdminTopUpsContent() {
  const admin = await requireRole("ADMIN");
  const [limits, recentTopUps] = await Promise.all([
    createGetTopUpLimits(new PrismaWalletRepository())(),
    listRecentShiftTopUps(admin.id),
  ]);

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6">
      <header className="print:hidden">
        <h1 className="font-heading text-ink text-2xl font-bold tracking-tight sm:text-3xl">
          Recargas en efectivo y ajustes
        </h1>
        <p className="text-ink-muted mt-0.5 text-sm">
          Busca al pasajero por correo, celular o código QR para recargar saldo o aplicar un
          reembolso o ajuste auditado.
        </p>
      </header>
      <WalletManager
        minCents={limits.minCents}
        maxCents={limits.maxCents}
        recentTopUps={recentTopUps}
      />
    </main>
  );
}

export default function AdminTopUpsPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-6 sm:px-6">
          <SkeletonRegion label="Cargando recargas…" className="space-y-5">
            <SkeletonHeader showBack={false} />
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="space-y-4 lg:col-span-7">
                <SkeletonForm fields={1} />
                <SkeletonCard lines={3} />
              </div>
              <div className="space-y-4 lg:col-span-5">
                <SkeletonForm fields={3} />
                <SkeletonCard lines={3} />
              </div>
            </div>
          </SkeletonRegion>
        </main>
      }
    >
      <AdminTopUpsContent />
    </Suspense>
  );
}
