import { Search, X } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";

import {
  DISCOUNT_SEARCH_MAX_LENGTH,
  DISCOUNT_SEARCH_MIN_LENGTH,
  discountSearchSchema,
  listAdminDiscounts,
} from "@/application/account/list-admin-discounts";
import { SkeletonCard, SkeletonHeader, SkeletonRegion } from "@/components/ui/skeleton";
import { PrismaDiscountRepository } from "@/infrastructure/account/prisma-discount-repository";
import { requireRole } from "@/lib/auth/require-role";

import { type AdminDiscountItemView, DiscountReviewList } from "./discount-review-list";

export interface DiscountReviewViewProps {
  role: "ADMIN" | "SUPERADMIN";
  basePath: "/admin/descuentos" | "/superadmin/descuentos";
  searchParams: Promise<{ q?: string }>;
}

const dateTimeFormat = new Intl.DateTimeFormat("es-MX", {
  timeZone: "America/Mexico_City",
  dateStyle: "medium",
  timeStyle: "short",
});

const dateOnlyFormat = new Intl.DateTimeFormat("es-MX", {
  timeZone: "UTC",
  dateStyle: "medium",
});

async function DiscountReviewContent({ role, basePath, searchParams }: DiscountReviewViewProps) {
  await requireRole(role);
  const params = await searchParams;
  const rawQuery = typeof params.q === "string" ? params.q.trim() : "";

  let validSearch: string | null = null;
  let searchError: string | null = null;

  if (rawQuery.length > 0) {
    const parsed = discountSearchSchema.safeParse(rawQuery);
    if (parsed.success) {
      validSearch = parsed.data;
    } else {
      searchError = parsed.error.issues[0]?.message ?? "Escribe al menos 2 caracteres para buscar.";
    }
  }

  const repo = new PrismaDiscountRepository();
  const records = await listAdminDiscounts(
    repo,
    new Date(),
    validSearch ? { search: validSearch } : undefined,
  );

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
          Revisa credenciales pendientes, busca un pasajero por nombre o correo y consulta los
          descuentos aprobados vigentes y próximos a vencer.
        </p>
      </header>

      {/* Búsqueda por nombre o correo (funciona sin JS con GET ?q=) */}
      <form
        method="get"
        action={basePath}
        role="search"
        aria-label="Buscar solicitudes por pasajero"
        className="border-line space-y-2 rounded-2xl border bg-white p-4 shadow-xs"
      >
        <label htmlFor="discount-passenger-search" className="text-ink block text-xs font-bold">
          Buscar pasajero
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search
              className="text-ink-muted pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              id="discount-passenger-search"
              name="q"
              type="search"
              enterKeyHint="search"
              minLength={DISCOUNT_SEARCH_MIN_LENGTH}
              maxLength={DISCOUNT_SEARCH_MAX_LENGTH}
              defaultValue={rawQuery}
              placeholder="Nombre o correo del pasajero"
              className="border-line-strong text-ink focus:border-brand focus:ring-brand/20 min-h-11 w-full rounded-xl border bg-white pr-3.5 pl-10 text-sm outline-none focus:ring-2"
            />
          </div>
          <button
            type="submit"
            className="pressable bg-brand hover:bg-brand-hover inline-flex min-h-11 cursor-pointer items-center justify-center rounded-xl px-5 text-sm font-bold text-white"
          >
            Buscar
          </button>
          {rawQuery.length > 0 && (
            <Link
              href={basePath}
              className="border-line-strong text-ink hover:bg-surface inline-flex min-h-11 items-center gap-1.5 rounded-xl border bg-white px-4 text-sm font-bold transition-colors"
            >
              <X className="size-4" aria-hidden="true" />
              Limpiar
            </Link>
          )}
        </div>
        {searchError ? (
          <p role="alert" className="text-danger-ink text-xs font-semibold">
            {searchError}
          </p>
        ) : validSearch ? (
          <p className="text-ink-muted text-xs">
            Mostrando resultados para <strong className="text-ink">«{validSearch}»</strong> (
            {items.length} {items.length === 1 ? "solicitud" : "solicitudes"}).
          </p>
        ) : null}
      </form>

      <DiscountReviewList items={items} searchQuery={validSearch} />
    </div>
  );
}

/** Vista compartida de revisión de descuentos Estudiante e INAPAM para ADMIN y SUPERADMIN. */
export function DiscountReviewView(props: DiscountReviewViewProps) {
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
        <DiscountReviewContent {...props} />
      </Suspense>
    </main>
  );
}
