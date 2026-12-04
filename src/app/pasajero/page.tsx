import { BadgePercent, ChevronRight, Clock, History, KeyRound, QrCode } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { createListPassengerNotices } from "@/application/announcements/list-passenger-notices";
import { createGetLiveMap } from "@/application/map/get-live-map";
import { createGetDocksStatus } from "@/application/passenger-info/get-docks-status";
import { systemClock } from "@/application/shared/ports";
import { createGetBalance } from "@/application/wallet/get-balance";
import { LiveMap } from "@/components/live-map/live-map";
import { LogoutButton } from "@/components/logout-button";
import { PassengerAvatar } from "@/components/passenger/passenger-avatar";
import { PrismaAccountRepository } from "@/infrastructure/account/prisma-account-repository";
import { PrismaAnnouncementRepository } from "@/infrastructure/announcements/prisma-announcement-repository";
import { createPrismaBoardingQueries } from "@/infrastructure/boarding/prisma-boarding-queries";
import { createPrismaLiveMapRepository } from "@/infrastructure/map/prisma-live-map-repository";
import { PrismaPassengerInfoRepository } from "@/infrastructure/passenger-info/prisma-passenger-info-repository";
import { PrismaWalletRepository } from "@/infrastructure/wallet/prisma-wallet-repository";
import { requireRole } from "@/lib/auth/require-role";

import { BoardingNotice } from "./boarding-notice";
import { DocksLiveBoard } from "./docks-live-board";
import { ServiceAnnouncements } from "./service-announcements";

export const metadata: Metadata = { title: "Pasajero" };

const currency = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });

function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "P";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

const SHORTCUTS = [
  {
    href: "/pasajero/horarios-tarifas",
    title: "Horarios y tarifas",
    description: "Apertura, cierre por muelle y precios vigentes",
    icon: Clock,
  },
  {
    href: "/pasajero/viajes",
    title: "Mis viajes",
    description: "Historial de cruces, lugares y tarifas pagadas",
    icon: History,
  },
  {
    href: "/pasajero/descuento",
    title: "Descuentos Estudiante e INAPAM",
    description: "Solicita o consulta tu tarifa preferencial",
    icon: BadgePercent,
  },
] as const;

export default async function PassengerPage() {
  const user = await requireRole("PASSENGER");
  const infoRepo = new PrismaPassengerInfoRepository();
  const announcementRepo = new PrismaAnnouncementRepository();
  const walletRepo = new PrismaWalletRepository();
  const mapRepo = createPrismaLiveMapRepository();

  const getDocksStatus = createGetDocksStatus({ repo: infoRepo, clock: systemClock });
  const listPassengerNotices = createListPassengerNotices({
    repo: announcementRepo,
    clock: systemClock,
  });
  const getBalance = createGetBalance({ repo: walletRepo, clock: systemClock });
  const getLiveMap = createGetLiveMap({ repo: mapRepo, clock: systemClock });

  const [initialStatus, currentBoarding, notices, balance, initialMap, profile] = await Promise.all(
    [
      getDocksStatus(),
      createPrismaBoardingQueries().findCurrentPassengerBoarding(user.id),
      listPassengerNotices(),
      getBalance(user.id).catch(() => ({
        balanceCents: 0,
        currentGeneralFareCents: null,
        belowGeneralFare: false,
      })),
      getLiveMap(),
      new PrismaAccountRepository().findById(user.id),
    ],
  );

  const initials = getInitials(user.fullName);
  const hasLiveNotices =
    currentBoarding !== null || notices.suspensions.length > 0 || notices.announcements.length > 0;
  const generalFareCents = balance.currentGeneralFareCents;
  const tripsAvailable =
    generalFareCents !== null && generalFareCents > 0
      ? Math.floor(balance.balanceCents / generalFareCents)
      : null;

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-4 pt-[max(env(safe-area-inset-top),1.25rem)] pb-6">
      {/* 1. Encabezado cálido con avatar o iniciales */}
      <header className="section-enter flex items-center gap-3.5">
        <PassengerAvatar initials={initials} photoKey={profile?.photoUrl ?? null} size="md" />

        <div className="min-w-0 flex-1">
          <h1 className="text-brand-accent text-xs font-bold tracking-wider uppercase">Pasajero</h1>
          <p className="font-heading text-ink truncate text-xl leading-tight font-bold tracking-[-0.02em] sm:text-2xl">
            Hola, {user.fullName}
          </p>
          <p className="text-ink-muted text-xs">Coatzacoalcos y Villa Allende</p>
        </div>
      </header>

      {/* 2. Tarjeta "Tu saldo" */}
      <section
        aria-labelledby="passenger-balance-heading"
        className="section-enter enter-delay-1 bg-brand rounded-[20px] p-5 text-white shadow-[0_6px_20px_rgb(11_60_93/0.22)]"
      >
        <h2 id="passenger-balance-heading" className="text-sm font-medium text-[#cfe3ec]">
          Tu saldo
        </h2>
        <p className="font-heading mt-1 text-[40px] leading-none font-bold tracking-[-0.02em] tabular-nums sm:text-[44px]">
          {currency.format(balance.balanceCents / 100)}
        </p>
        {generalFareCents !== null && tripsAvailable !== null ? (
          <p className="mt-2 text-sm text-[#cfe3ec] tabular-nums">
            Tarifa general {currency.format(generalFareCents / 100)} · te alcanza para{" "}
            {tripsAvailable} {tripsAvailable === 1 ? "viaje" : "viajes"}
          </p>
        ) : null}

        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <Link
            href="/pasajero/saldo/recargar"
            className="pressable text-brand focus-visible:ring-sky/60 flex h-11 cursor-pointer touch-manipulation items-center justify-center rounded-xl bg-white text-[15px] font-bold transition-colors duration-150 outline-none hover:bg-[#f0f7fa] focus-visible:ring-4"
          >
            Recargar
          </Link>
          <Link
            href="/pasajero/saldo"
            className="pressable focus-visible:ring-sky/60 flex h-11 cursor-pointer touch-manipulation items-center justify-center rounded-xl border border-[#5e87a3] bg-transparent text-[15px] font-bold text-white transition-colors duration-150 outline-none hover:bg-white/10 focus-visible:ring-4"
          >
            Movimientos
          </Link>
        </div>
      </section>

      {/* 3. Botón grande "Mostrar mi QR" debajo de "Tu saldo" */}
      <div className="section-enter enter-delay-2">
        <Link
          href="/pasajero/qr"
          aria-label="Mostrar mi QR"
          aria-describedby="passenger-qr-desc"
          className="pressable bg-brand-accent hover:bg-brand focus-visible:ring-brand-accent/40 flex min-h-16 w-full cursor-pointer touch-manipulation items-center justify-center gap-3 rounded-2xl px-5 py-3.5 text-white shadow-[0_4px_14px_rgb(11_94_112/0.26)] outline-none focus-visible:ring-4"
        >
          <QrCode className="size-7 shrink-0 text-white" aria-hidden="true" />
          <span className="font-heading text-lg leading-tight font-bold tracking-[-0.01em]">
            Mostrar mi QR{" "}
            <span id="passenger-qr-desc" className="font-sans text-sm font-normal text-[#d8f1f5]">
              para abordar
            </span>
          </span>
        </Link>
      </div>

      {/* 4. Avisos del servicio y aviso de abordaje */}
      {hasLiveNotices ? (
        <div className="section-enter enter-delay-2 flex flex-col gap-3">
          <BoardingNotice initial={currentBoarding} />
          <ServiceAnnouncements notices={notices} />
        </div>
      ) : (
        <BoardingNotice initial={currentBoarding} />
      )}

      {/* 5. Mapa en vivo incrustado */}
      <section
        id="mapa-en-vivo"
        aria-labelledby="passenger-map-heading"
        className="section-enter enter-delay-3 scroll-mt-5 space-y-2.5"
      >
        <div className="flex items-baseline justify-between gap-2">
          <h2
            id="passenger-map-heading"
            className="font-heading text-ink text-lg font-bold tracking-[-0.02em]"
          >
            Mapa en vivo
          </h2>
          <span className="text-ink-muted text-xs">Toca una embarcación para ver detalles</span>
        </div>
        <LiveMap initial={initialMap} showOccupancy={false} embedded />
      </section>

      {/* 6. Estado de los muelles en vivo */}
      <div className="section-enter enter-delay-4">
        <DocksLiveBoard initialStatus={initialStatus} />
      </div>

      {/* 7. Accesos rápidos */}
      <section
        aria-labelledby="passenger-shortcuts-heading"
        className="section-enter enter-delay-5 space-y-3"
      >
        <h2
          id="passenger-shortcuts-heading"
          className="font-heading text-ink text-lg font-bold tracking-[-0.02em]"
        >
          Accesos rápidos
        </h2>

        <div className="grid gap-3 sm:grid-cols-2">
          {SHORTCUTS.map(({ href, title, description, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className="pressable border-line hover:border-brand/40 focus-visible:ring-brand-accent/40 flex min-h-[72px] cursor-pointer touch-manipulation items-center gap-3.5 rounded-2xl border bg-white p-4 shadow-[0_1px_2px_rgb(15_36_51/0.05)] outline-none focus-visible:ring-4"
            >
              <span
                aria-hidden="true"
                className="bg-brand/8 text-brand flex size-11 shrink-0 items-center justify-center rounded-xl"
              >
                <Icon className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-heading text-ink text-[15px] leading-snug font-bold">{title}</p>
                <p className="text-ink-muted mt-0.5 text-xs leading-relaxed">{description}</p>
              </div>
              <ChevronRight className="text-ink-muted size-5 shrink-0" aria-hidden="true" />
            </Link>
          ))}
        </div>
      </section>

      {/* 8. Acciones secundarias de cuenta */}
      <footer
        aria-label="Acciones de cuenta"
        className="section-enter enter-delay-6 border-line flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t pt-4 text-sm"
      >
        <Link
          href="/cuenta/cambiar-contrasena"
          className="text-brand-accent decoration-brand-accent/40 hover:decoration-brand-accent focus-visible:ring-brand-accent/40 inline-flex min-h-11 cursor-pointer touch-manipulation items-center gap-1.5 rounded font-bold underline underline-offset-4 outline-none focus-visible:ring-2"
        >
          <KeyRound className="size-4 shrink-0" aria-hidden="true" />
          Cambiar contraseña
        </Link>
        <LogoutButton />
      </footer>
    </main>
  );
}
