import { TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { z } from "zod";

import { systemClock } from "@/application/shared/ports";
import { createGetBalance } from "@/application/wallet/get-balance";
import { createListTransactions } from "@/application/wallet/list-transactions";
import type { WalletTransactionFilter, WalletTransactionItem } from "@/application/wallet/ports";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { intRangeSchema } from "@/domain/shared/validators";
import { PrismaWalletRepository } from "@/infrastructure/wallet/prisma-wallet-repository";
import { requireRole } from "@/lib/auth/require-role";
import { OfflineSnapshot } from "@/components/offline-snapshot";

import { PassengerPageHeader } from "../passenger-page-header";
import { TransactionHistory, type WalletTransactionRowView } from "./transaction-history";

export const metadata: Metadata = { title: "Mi saldo" };

const MEXICO_TIMEZONE = "America/Mexico_City";

const currency = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });

const timeFormatter = new Intl.DateTimeFormat("es-MX", {
  timeZone: MEXICO_TIMEZONE,
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const dateKeyFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: MEXICO_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const shortDayFormatter = new Intl.DateTimeFormat("es-MX", {
  timeZone: MEXICO_TIMEZONE,
  day: "numeric",
  month: "short",
});

const shortDayWithYearFormatter = new Intl.DateTimeFormat("es-MX", {
  timeZone: MEXICO_TIMEZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
});

const SLUG_TO_FILTER: Record<string, WalletTransactionFilter> = {
  todos: "ALL",
  viajes: "TRIPS",
  recargas: "TOPUPS",
  reembolsos: "REFUNDS",
  ajustes: "ADJUSTMENTS",
};

const FILTER_TO_SLUG: Record<WalletTransactionFilter, string> = {
  ALL: "todos",
  TRIPS: "viajes",
  TOPUPS: "recargas",
  REFUNDS: "reembolsos",
  ADJUSTMENTS: "ajustes",
};

function parseFilterParam(raw: string | undefined): WalletTransactionFilter {
  if (!raw) return "ALL";
  return SLUG_TO_FILTER[raw.toLowerCase()] ?? "ALL";
}

function formatDayLabel(date: Date, now: Date): string {
  const key = dateKeyFormatter.format(date);
  const todayKey = dateKeyFormatter.format(now);
  if (key === todayKey) return "Hoy";

  const yesterday = new Date(now.getTime() - 86_400_000);
  if (key === dateKeyFormatter.format(yesterday)) return "Ayer";

  if (key.slice(0, 4) === todayKey.slice(0, 4)) {
    return shortDayFormatter.format(date).replace(".", "");
  }
  return shortDayWithYearFormatter.format(date).replace(".", "");
}

function formatAmount(cents: number): string {
  const amount = currency.format(Math.abs(cents) / 100);
  return `${cents >= 0 ? "+" : "−"}${amount}`;
}

function buildTitle(item: WalletTransactionItem): string {
  switch (item.type) {
    case "FARE_CHARGE":
      return item.destinationDockName ? `Viaje a ${item.destinationDockName}` : "Cobro de cruce";
    case "TOPUP_CASH":
      return "Recarga en efectivo";
    case "TOPUP_ONLINE":
      return "Recarga en línea";
    case "REFUND":
      return "Reembolso";
    case "ADJUSTMENT":
      return "Ajuste de saldo";
  }
}

function buildSubtitle(item: WalletTransactionItem): string {
  switch (item.type) {
    case "FARE_CHARGE": {
      const parts = [item.vesselName, item.seatNumber ? `lugar ${item.seatNumber}` : null].filter(
        Boolean,
      );
      return parts.length > 0 ? parts.join(" · ") : (item.reason ?? "Cruce registrado");
    }
    case "TOPUP_CASH":
      return item.dockName ? `Taquilla ${item.dockName}` : "Taquilla";
    case "TOPUP_ONLINE":
      return "Tarjeta";
    case "REFUND":
      return item.reason ?? "Devolución a saldo";
    case "ADJUSTMENT":
      return item.reason ?? "Ajuste administrativo";
  }
}

function buildDetail(item: WalletTransactionItem): string {
  const parts: string[] = [];
  if (item.type === "FARE_CHARGE") {
    if (item.originDockName) parts.push(`Muelle ${item.originDockName}`);
    if (item.vesselName) parts.push(item.vesselName);
    if (item.seatNumber) parts.push(`Lugar ${item.seatNumber}`);
    if (item.performedByName) parts.push(`Escaneado por ${item.performedByName}`);
  } else if (item.type === "TOPUP_CASH") {
    if (item.dockName) parts.push(`Taquilla ${item.dockName}`);
    if (item.performedByName) parts.push(`Recibido por ${item.performedByName}`);
  } else if (item.type === "TOPUP_ONLINE") {
    parts.push("Pago aprobado en Mercado Pago");
  } else {
    if (item.reason) parts.push(item.reason);
    if (item.dockName) parts.push(`Muelle ${item.dockName}`);
    if (item.performedByName) parts.push(`Registrado por ${item.performedByName}`);
  }

  return parts.length > 0
    ? parts.join(" · ")
    : (item.reason ?? "Movimiento registrado en tu cuenta");
}

function toRowView(item: WalletTransactionItem, now: Date): WalletTransactionRowView {
  return {
    id: item.id,
    type: item.type,
    dayLabel: formatDayLabel(item.createdAt, now),
    timeLabel: timeFormatter.format(item.createdAt),
    title: buildTitle(item),
    subtitle: buildSubtitle(item),
    detail: buildDetail(item),
    amountText: formatAmount(item.amountCents),
    isPositive: item.amountCents >= 0,
    balanceAfterText: currency.format(item.balanceAfterCents / 100),
    shortFolio: item.id.slice(0, 8).toUpperCase(),
  };
}

function buildPageHref(page: number, filter: WalletTransactionFilter): string {
  const params = new URLSearchParams();
  if (filter !== "ALL") params.set("tipo", FILTER_TO_SLUG[filter]);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/pasajero/saldo?${query}` : "/pasajero/saldo";
}

interface PassengerWalletPageProps {
  searchParams: Promise<{ page?: string; tipo?: string }>;
}

const walletSearchParamsSchema = z.object({
  page: intRangeSchema({ min: 1, max: 10_000 }).catch(1),
  tipo: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.enum(["todos", "viajes", "recargas", "reembolsos", "ajustes"]))
    .catch("todos"),
});

async function PassengerWalletContent({ searchParams }: PassengerWalletPageProps) {
  const passenger = await requireRole("PASSENGER");
  const rawParams = await searchParams;
  const parsedParams = walletSearchParamsSchema.parse({
    page: rawParams.page ?? 1,
    tipo: rawParams.tipo ?? "todos",
  });
  const activeFilter = parseFilterParam(parsedParams.tipo);
  const now = systemClock.now();
  const repo = new PrismaWalletRepository();

  const [balance, history] = await Promise.all([
    createGetBalance({ repo, clock: systemClock })(passenger.id),
    createListTransactions(repo)(passenger.id, String(parsedParams.page), activeFilter),
  ]);

  const displayedPageCount = Math.max(history.totalPages, 1);
  const rows = history.items.map((item) => toRowView(item, now));
  const showAdjustmentsFilter = Boolean(history.hasAdjustments) || activeFilter === "ADJUSTMENTS";

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-4 pt-[max(env(safe-area-inset-top),1rem)] pb-6">
      <OfflineSnapshot
        userId={passenger.id}
        kind="balance"
        data={{
          balanceCents: balance.balanceCents,
          belowGeneralFare: balance.belowGeneralFare,
          currentGeneralFareCents: balance.currentGeneralFareCents,
        }}
      />
      {history.page === 1 && activeFilter === "ALL" && (
        <OfflineSnapshot
          userId={passenger.id}
          kind="wallet-history"
          data={{
            items: history.items.map((item) => ({
              id: item.id,
              typeLabel: buildTitle(item),
              createdAtIso: item.createdAt.toISOString(),
              reason: item.reason ?? null,
              dockName: item.dockName ?? null,
              amountCents: item.amountCents,
            })),
          }}
        />
      )}
      {/* Encabezado */}
      <PassengerPageHeader title="Mi saldo" />

      {/* Tarjeta de marca "Saldo actual" */}
      <section
        aria-label="Saldo actual"
        className="bg-brand flex items-center justify-between gap-3 rounded-[18px] p-4 text-white shadow-[0_6px_20px_rgb(11_60_93/0.2)]"
      >
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-[#cfe3ec]">Saldo actual</p>
          <p className="font-heading mt-0.5 text-[32px] leading-tight font-bold tracking-[-0.02em] tabular-nums">
            {currency.format(balance.balanceCents / 100)}
          </p>
        </div>

        <Link
          href="/pasajero/saldo/recargar"
          className="pressable text-brand focus-visible:ring-sky/60 flex h-11 shrink-0 cursor-pointer touch-manipulation items-center justify-center rounded-xl bg-white px-4 text-[15px] font-bold transition-colors duration-150 outline-none hover:bg-[#f0f7fa] focus-visible:ring-4"
        >
          Recargar
        </Link>
      </section>

      {/* Aviso de saldo bajo */}
      {balance.belowGeneralFare && balance.currentGeneralFareCents !== null && (
        <p
          role="status"
          className="border-warning-ink/20 bg-warning-bg text-warning-ink flex items-start gap-2.5 rounded-[14px] border p-3.5 text-sm leading-snug"
        >
          <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          <span>
            Tu saldo es menor que la tarifa general vigente de{" "}
            <strong className="tabular-nums">
              {currency.format(balance.currentGeneralFareCents / 100)}
            </strong>
            . Recarga antes de abordar.
          </span>
        </p>
      )}

      {/* Filtros y lista de movimientos */}
      <TransactionHistory
        items={rows}
        activeFilter={activeFilter}
        showAdjustmentsFilter={showAdjustmentsFilter}
      />

      {/* Paginación */}
      {history.totalPages > 1 && (
        <nav
          aria-label="Paginación del historial"
          className="mt-1 flex items-center justify-between gap-2 pt-1"
        >
          {history.page > 1 ? (
            <Link
              href={buildPageHref(history.page - 1, activeFilter)}
              className="pressable border-line text-brand hover:border-brand/40 focus-visible:ring-brand-accent/40 inline-flex min-h-11 cursor-pointer touch-manipulation items-center rounded-xl border bg-white px-3.5 text-sm font-bold outline-none focus-visible:ring-4"
            >
              ← Más recientes
            </Link>
          ) : (
            <span />
          )}

          <span className="text-ink-muted text-xs font-semibold tabular-nums">
            Página {history.page} de {displayedPageCount}
          </span>

          {history.page < history.totalPages ? (
            <Link
              href={buildPageHref(history.page + 1, activeFilter)}
              className="pressable border-line text-brand hover:border-brand/40 focus-visible:ring-brand-accent/40 inline-flex min-h-11 cursor-pointer touch-manipulation items-center rounded-xl border bg-white px-3.5 text-sm font-bold outline-none focus-visible:ring-4"
            >
              Más antiguos →
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </main>
  );
}

export default function PassengerWalletPage(props: PassengerWalletPageProps) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-4 pt-[max(env(safe-area-inset-top),1rem)] pb-6">
          <SkeletonRegion label="Cargando saldo y movimientos…" className="flex flex-col gap-4">
            <div className="flex items-center gap-2.5">
              <Skeleton className="size-11 shrink-0 rounded-full" />
              <Skeleton className="h-7 w-32" />
            </div>
            <Skeleton className="h-[88px] w-full rounded-[18px]" />
            <div className="flex flex-wrap gap-2">
              <Skeleton className="h-10 w-20 rounded-full" />
              <Skeleton className="h-10 w-20 rounded-full" />
              <Skeleton className="h-10 w-24 rounded-full" />
              <Skeleton className="h-10 w-28 rounded-full" />
            </div>
            <Skeleton className="h-4 w-16" />
            <div className="space-y-2.5">
              {Array.from({ length: 4 }, (_, index) => (
                <div
                  key={index}
                  className="border-line flex items-center gap-3 rounded-[14px] border bg-white p-3.5"
                >
                  <Skeleton className="size-10 shrink-0 rounded-full" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-36" />
                    <Skeleton className="h-3 w-28" />
                  </div>
                  <div className="flex flex-col items-end gap-1.5">
                    <Skeleton className="h-4 w-16" />
                    <Skeleton className="h-3 w-14" />
                  </div>
                </div>
              ))}
            </div>
          </SkeletonRegion>
        </main>
      }
    >
      <PassengerWalletContent {...props} />
    </Suspense>
  );
}
