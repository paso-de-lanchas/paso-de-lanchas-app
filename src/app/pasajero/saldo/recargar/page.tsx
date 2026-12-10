import { Check, ChevronLeft, CircleAlert, LoaderCircle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { createGetOnlinePaymentStatus } from "@/application/payments/get-online-payment-status";
import { systemClock } from "@/application/shared/ports";
import { createGetBalance } from "@/application/wallet/get-balance";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { PrismaPaymentRepository } from "@/infrastructure/payments/prisma-payment-repository";
import { PrismaWalletRepository } from "@/infrastructure/wallet/prisma-wallet-repository";
import { requireRole } from "@/lib/auth/require-role";

import { PendingPaymentRefresh } from "./pending-payment-refresh";
import { TopUpForm, type TopUpLimitsView } from "./top-up-form";

export const metadata: Metadata = { title: "Recargar saldo" };

const currency = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });

const dateTimeFormatter = new Intl.DateTimeFormat("es-MX", {
  timeZone: "America/Mexico_City",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

interface OnlineTopUpPageProps {
  searchParams: Promise<{ paymentId?: string | string[] }>;
}

async function OnlineTopUpContent({ searchParams }: OnlineTopUpPageProps) {
  const passenger = await requireRole("PASSENGER");
  const { paymentId } = await searchParams;
  const paymentRepo = new PrismaPaymentRepository();
  const walletRepo = new PrismaWalletRepository();

  const [limits, paymentStatus, balance] = await Promise.all([
    paymentRepo.getTopUpLimits(),
    createGetOnlinePaymentStatus(paymentRepo)(paymentId, passenger.id),
    createGetBalance({ repo: walletRepo, clock: systemClock })(passenger.id),
  ]);

  const hasPaymentId = typeof paymentId === "string" && paymentId.length > 0;
  const paymentSummary =
    hasPaymentId && paymentStatus !== null
      ? await paymentRepo.getPaymentSummary(paymentId, passenger.id)
      : null;

  const limitsView: TopUpLimitsView = {
    minimum: {
      cents: limits.minimum.cents,
      decimal: limits.minimum.toDecimalString(),
      label: limits.minimum.format(),
    },
    maximum: {
      cents: limits.maximum.cents,
      decimal: limits.maximum.toDecimalString(),
      label: limits.maximum.format(),
    },
  };

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-4 pt-[max(env(safe-area-inset-top),1rem)] pb-6">
      {/* Encabezado */}
      <header className="flex items-center gap-2.5">
        <Link
          href="/pasajero/saldo"
          aria-label="Volver a Mi saldo"
          className="pressable border-line text-ink hover:border-brand/40 focus-visible:ring-brand-accent/40 flex size-11 shrink-0 cursor-pointer touch-manipulation items-center justify-center rounded-full border bg-white outline-none focus-visible:ring-4"
        >
          <ChevronLeft className="size-5" aria-hidden="true" />
        </Link>
        <h1 className="font-heading text-brand text-[22px] leading-tight font-bold tracking-[-0.02em]">
          Recargar saldo
        </h1>
      </header>

      {/* Estado 1: Recarga aprobada y acreditada */}
      {hasPaymentId && paymentStatus === "APPROVED" && (
        <section
          role="status"
          aria-label="Recarga acreditada"
          className="boarded-enter flex flex-1 flex-col gap-4"
        >
          <div className="flex flex-col items-center gap-2 pt-2 text-center">
            <span
              aria-hidden="true"
              className="flex size-[72px] shrink-0 items-center justify-center rounded-full bg-[#1e6b3a] text-white shadow-[0_6px_18px_rgb(30_107_58/0.25)]"
            >
              <Check className="size-9 stroke-[2.5]" />
            </span>
            <h2 className="font-heading text-ink text-[26px] leading-tight font-bold tracking-[-0.02em]">
              Recarga acreditada
            </h2>
            <p className="text-ink-muted text-[15px]">Tu saldo ya está disponible para abordar</p>
          </div>

          <div className="bg-brand flex flex-col items-center gap-1 rounded-[20px] p-5 text-center text-white shadow-[0_6px_20px_rgb(11_60_93/0.22)]">
            <span className="text-sm text-[#cfe3ec]">Nuevo saldo</span>
            <span className="font-heading text-[44px] leading-none font-bold tracking-[-0.02em] tabular-nums">
              {currency.format(balance.balanceCents / 100)}
            </span>
          </div>

          {paymentSummary && (
            <dl className="border-line divide-y divide-[#e4ebf0] rounded-[18px] border bg-white px-4 py-1 text-[15px] shadow-[0_1px_2px_rgb(15_36_51/0.04)]">
              <div className="flex items-center justify-between gap-3 py-3">
                <dt className="text-ink-muted">Monto recargado</dt>
                <dd className="text-ink font-bold tabular-nums">
                  {currency.format(paymentSummary.amountCents / 100)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-3">
                <dt className="text-ink-muted">Forma de pago</dt>
                <dd className="text-ink font-bold">Tarjeta (en línea)</dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-3">
                <dt className="text-ink-muted">Folio</dt>
                <dd className="text-ink font-mono text-sm font-bold">
                  {paymentSummary.id.slice(0, 8).toUpperCase()}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-3">
                <dt className="text-ink-muted">Fecha</dt>
                <dd className="text-ink text-right font-bold">
                  {dateTimeFormatter.format(paymentSummary.confirmedAt ?? paymentSummary.createdAt)}
                </dd>
              </div>
            </dl>
          )}

          <div className="mt-auto flex flex-col gap-2.5 pt-2">
            <Link
              href="/pasajero/saldo"
              className="pressable bg-brand-accent hover:bg-brand focus-visible:ring-brand-accent/40 flex h-[52px] w-full cursor-pointer touch-manipulation items-center justify-center rounded-[14px] text-[17px] font-bold text-white outline-none focus-visible:ring-4"
            >
              Ver mis movimientos
            </Link>
            <Link
              href="/pasajero"
              className="pressable border-line text-ink hover:border-brand/40 focus-visible:ring-brand-accent/40 flex h-12 w-full cursor-pointer touch-manipulation items-center justify-center rounded-[14px] border bg-white text-base font-bold outline-none focus-visible:ring-4"
            >
              Volver al inicio
            </Link>
          </div>
        </section>
      )}

      {/* Estado 2: Pendiente de confirmación */}
      {hasPaymentId && paymentStatus === "PENDING" && (
        <section
          role="status"
          aria-label="Estamos confirmando tu pago"
          className="flex flex-1 flex-col gap-4"
        >
          <PendingPaymentRefresh />
          <div className="border-warning-ink/25 bg-warning-bg text-warning-ink flex flex-col items-center gap-3 rounded-[18px] border-2 p-6 text-center">
            <span
              aria-hidden="true"
              className="flex size-14 items-center justify-center rounded-full bg-white/80"
            >
              <LoaderCircle className="size-7 animate-spin" />
            </span>
            <h2 className="font-heading text-2xl leading-tight font-bold">
              Estamos confirmando tu pago
            </h2>
            <p className="text-[15px] leading-relaxed">
              Acreditaremos tu saldo en cuanto Mercado Pago confirme la operación. Esta pantalla se
              actualiza sola cada pocos segundos.
            </p>
          </div>

          <div className="mt-auto flex flex-col gap-2.5 pt-2">
            <Link
              href="/pasajero/saldo"
              className="pressable border-line text-ink hover:border-brand/40 focus-visible:ring-brand-accent/40 flex h-12 w-full cursor-pointer touch-manipulation items-center justify-center rounded-[14px] border bg-white text-base font-bold outline-none focus-visible:ring-4"
            >
              Ver mis movimientos
            </Link>
            <Link
              href="/pasajero"
              className="pressable border-line text-ink hover:border-brand/40 focus-visible:ring-brand-accent/40 flex h-12 w-full cursor-pointer touch-manipulation items-center justify-center rounded-[14px] border bg-white text-base font-bold outline-none focus-visible:ring-4"
            >
              Volver al inicio
            </Link>
          </div>
        </section>
      )}

      {/* Estado 3: Rechazada o cancelada */}
      {hasPaymentId && paymentStatus === "REJECTED" && (
        <section className="flex flex-1 flex-col gap-4">
          <div
            role="alert"
            aria-label="El pago no se aprobó"
            className="border-danger-ink bg-danger-bg flex flex-col items-center gap-2.5 rounded-[18px] border-2 p-5 text-center"
          >
            <CircleAlert className="text-danger-ink size-10" aria-hidden="true" />
            <h2 className="font-heading text-danger-ink text-2xl leading-tight font-bold">
              El pago no se aprobó
            </h2>
            <p className="text-[15px] leading-relaxed text-[#5e2a2a]">
              No se hizo ningún cargo y tu saldo sigue en{" "}
              <strong className="tabular-nums">
                {currency.format(balance.balanceCents / 100)}
              </strong>
              . Revisa los datos de tu tarjeta o intenta con otra.
            </p>
          </div>

          <div className="mt-auto flex flex-col gap-2.5 pt-2">
            <Link
              href="/pasajero/saldo/recargar"
              className="pressable bg-brand-accent hover:bg-brand focus-visible:ring-brand-accent/40 flex h-14 w-full cursor-pointer touch-manipulation items-center justify-center rounded-2xl text-[17px] font-bold text-white outline-none focus-visible:ring-4"
            >
              Intentar de nuevo
            </Link>
            <Link
              href="/pasajero"
              className="pressable border-line text-ink hover:border-brand/40 focus-visible:ring-brand-accent/40 flex h-12 w-full cursor-pointer touch-manipulation items-center justify-center rounded-[14px] border bg-white text-base font-bold outline-none focus-visible:ring-4"
            >
              Volver al inicio
            </Link>
          </div>
        </section>
      )}

      {/* Pago no encontrado: aviso y formulario disponible */}
      {hasPaymentId && paymentStatus === null && (
        <p
          role="status"
          className="border-line text-ink-muted rounded-[14px] border bg-white p-4 text-sm"
        >
          No encontramos esa recarga en tu cuenta.
        </p>
      )}

      {/* Formulario principal (cuando no hay paymentId o no se encontró) */}
      {(!hasPaymentId || paymentStatus === null) && (
        <TopUpForm
          limits={limitsView}
          balanceCents={balance.balanceCents}
          generalFareCents={balance.currentGeneralFareCents}
        />
      )}
    </main>
  );
}

export default function OnlineTopUpPage(props: OnlineTopUpPageProps) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-4 pt-[max(env(safe-area-inset-top),1rem)] pb-6">
          <SkeletonRegion label="Cargando recarga…" className="flex flex-col gap-4">
            <div className="flex items-center gap-2.5">
              <Skeleton className="size-11 shrink-0 rounded-full" />
              <Skeleton className="h-7 w-40" />
            </div>
            <Skeleton className="h-14 w-full rounded-[14px]" />
            <Skeleton className="h-5 w-48" />
            <div className="grid grid-cols-2 gap-2.5">
              <Skeleton className="h-14 rounded-[14px]" />
              <Skeleton className="h-14 rounded-[14px]" />
              <Skeleton className="h-14 rounded-[14px]" />
              <Skeleton className="h-14 rounded-[14px]" />
            </div>
            <Skeleton className="h-[52px] w-full rounded-xl" />
            <Skeleton className="h-20 w-full rounded-[14px]" />
            <Skeleton className="h-[58px] w-full rounded-2xl" />
          </SkeletonRegion>
        </main>
      }
    >
      <OnlineTopUpContent {...props} />
    </Suspense>
  );
}
