import type { Metadata } from "next";
import { Suspense } from "react";

import { listAdminDiscounts } from "@/application/account/list-admin-discounts";
import { SkeletonCard, SkeletonHeader, SkeletonRegion } from "@/components/ui/skeleton";
import { PrismaDiscountRepository } from "@/infrastructure/account/prisma-discount-repository";
import { requireRole } from "@/lib/auth/require-role";

import { type AdminDiscountItemView, PendingDiscountsReviewList } from "./review-list";

export const metadata: Metadata = { title: "Descuentos | Administrador" };

const dateTimeFormat = new Intl.DateTimeFormat("es-MX", {
  timeZone: "America/Mexico_City",
  dateStyle: "medium",
  timeStyle: "short",
});

const dateOnlyFormat = new Intl.DateTimeFormat("es-MX", {
  timeZone: "UTC",
  dateStyle: "medium",
});

async function DiscountsContent() {
  await requireRole("ADMIN");
  const repo = new PrismaDiscountRepository();
  const records = await listAdminDiscounts(repo);

  const items: AdminDiscountItemView[] = records.map((item) => ({
    id: item.id,
    passengerName: item.passengerName,
    passengerEmail: item.passengerEmail,
    discountType: item.discountType,
    status: item.status,
    createdAtLabel: dateTimeFormat.format(item.createdAt),
    validUntilLabel: item.validUntil ? dateOnlyFormat.format(item.validUntil) : null,
    reviewedAtLabel: item.reviewedAt ? dateTimeFormat.format(item.reviewedAt) : null,
    reviewedByName: item.reviewedByName ?? null,
    rejectionReason: item.rejectionReason,
    daysUntilExpiry: item.daysUntilExpiry,
    expiringSoon: item.expiringSoon,
  }));

  return (
    <div className="space-y-6">
      <header>
        <p className="text-brand-accent text-xs font-bold tracking-wider uppercase">
          Gestión de descuentos
        </p>
        <h1 className="font-heading text-ink mt-0.5 text-2xl font-bold tracking-tight sm:text-3xl">
          Descuentos Estudiante e INAPAM
        </h1>
        <p className="text-ink-muted mt-0.5 text-sm">
          Revisa credenciales pendientes, asigna vigencia o consulta los descuentos aprobados
          vigentes y próximos a vencer.
        </p>
      </header>

      <PendingDiscountsReviewList items={items} />
    </div>
  );
}

export default function AdminDiscountsPage() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
      <Suspense
        fallback={
          <SkeletonRegion label="Cargando descuentos…" className="space-y-6">
            <SkeletonHeader showBack={false} />
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="lg:col-span-4">
                <SkeletonCard lines={4} />
              </div>
              <div className="lg:col-span-8">
                <SkeletonCard lines={6} hasAction />
              </div>
            </div>
          </SkeletonRegion>
        }
      >
        <DiscountsContent />
      </Suspense>
    </main>
  );
}
