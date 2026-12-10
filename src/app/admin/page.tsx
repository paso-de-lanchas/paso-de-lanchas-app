import {
  AlertTriangle,
  Anchor,
  ArrowRight,
  Bell,
  Landmark,
  Map as MapIcon,
  QrCode,
  Users,
  Wallet,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { createListAdminNotifications } from "@/application/admin-notifications/list-admin-notifications";
import { createGetCashDesk, createGetDayDashboard } from "@/application/cash/cash-desk";
import { systemClock } from "@/application/shared/ports";
import { createListDockTrips } from "@/application/trips/list-dock-trips";
import { HomeBackGuard } from "@/components/navigation/home-back-guard";
import {
  SkeletonCard,
  SkeletonHeader,
  SkeletonList,
  SkeletonRegion,
} from "@/components/ui/skeleton";
import { canOperateKind } from "@/domain/auth/staff-area";
import { Money } from "@/domain/shared/money";
import { PrismaAdminNotificationsReader } from "@/infrastructure/admin-notifications/prisma-admin-notifications-reader";
import { createPrismaBoardingQueries } from "@/infrastructure/boarding/prisma-boarding-queries";
import { PrismaCashShiftRepository } from "@/infrastructure/cash/prisma-cash-shift-repository";
import { prisma } from "@/infrastructure/db/prisma";
import { PrismaDepartureRepository } from "@/infrastructure/departures/prisma-departure-repository";
import { PrismaDockTripsReader } from "@/infrastructure/trips/prisma-dock-trips-reader";
import { getMaxTripMinutes } from "@/infrastructure/trips/trip-settings";
import { getCurrentStaffPost } from "@/lib/auth/auth";
import { requireRole } from "@/lib/auth/require-role";

export const metadata: Metadata = { title: "Administrador" };

const todayDateFormat = new Intl.DateTimeFormat("es-MX", {
  timeZone: "America/Mexico_City",
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});

async function AdminDashboardContent() {
  const admin = await requireRole("ADMIN");
  const post = await getCurrentStaffPost(admin.id);
  const now = new Date();

  const cashRepo = new PrismaCashShiftRepository();
  const departureRepo = new PrismaDepartureRepository(prisma);
  const boardingQueries = createPrismaBoardingQueries();

  const [
    dock,
    boatBoarding,
    ferryBoarding,
    departures,
    desk,
    board,
    maxTripMinutes,
    announcements,
    adminNotifications,
  ] = await Promise.all([
    post.dockId
      ? prisma.dock.findUnique({ where: { id: post.dockId }, select: { id: true, name: true } })
      : null,
    post.dockId && canOperateKind(post.area, "BOAT")
      ? boardingQueries.findDockBoarding(post.dockId, "BOAT")
      : null,
    post.dockId && canOperateKind(post.area, "FERRY")
      ? boardingQueries.findDockBoarding(post.dockId, "FERRY")
      : null,
    post.dockId ? departureRepo.listDeparturesByDock(post.dockId) : [],
    createGetCashDesk(cashRepo)(admin.id),
    createGetDayDashboard(cashRepo)(),
    getMaxTripMinutes(),
    prisma.announcement.findMany({
      where: {
        startsAt: { lte: now },
        OR: [{ endsAt: null }, { endsAt: { gt: now } }],
        ...(post.dockId ? { AND: [{ OR: [{ dockId: null }, { dockId: post.dockId }] }] } : {}),
      },
      orderBy: { startsAt: "desc" },
      take: 4,
      select: { id: true, title: true, message: true, dockId: true },
    }),
    createListAdminNotifications(new PrismaAdminNotificationsReader())({
      dockId: post.dockId,
      area: post.area,
    }),
  ]);

  const boarding = boatBoarding ?? ferryBoarding;

  const allTrips = post.dockId
    ? await createListDockTrips(new PrismaDockTripsReader(prisma), systemClock)(
        post.dockId,
        maxTripMinutes,
      )
    : [];
  const trips = allTrips.filter((t) => canOperateKind(post.area, t.vesselKind));
  const areaDepartures = departures.filter((d) => canOperateKind(post.area, d.vesselKind));

  const queuedCount = areaDepartures.filter((d) => d.status === "QUEUED").length;
  const pendingArrivalsCount = adminNotifications.items.filter((i) => i.kind === "ARRIVAL").length;
  const pendingStartsCount = adminNotifications.items.filter((i) => i.kind === "TRIP_START").length;
  const pendingSeatReleasesCount = adminNotifications.items.filter(
    (i) => i.kind === "SEAT_RELEASE",
  ).length;
  const pendingQueueExitsCount = adminNotifications.items.filter(
    (i) => i.kind === "QUEUE_EXIT",
  ).length;
  const pendingServiceRequestsCount = adminNotifications.items.filter(
    (i) => i.kind === "SERVICE_REQUEST",
  ).length;
  const pendingConfirmationsCount = adminNotifications.total;
  const pendingSummaryParts = [
    pendingArrivalsCount > 0
      ? `${pendingArrivalsCount} ${pendingArrivalsCount === 1 ? "llegada" : "llegadas"}`
      : null,
    pendingStartsCount > 0
      ? `${pendingStartsCount} ${pendingStartsCount === 1 ? "solicitud de salida" : "solicitudes de salida"}`
      : null,
    pendingSeatReleasesCount > 0
      ? `${pendingSeatReleasesCount} ${pendingSeatReleasesCount === 1 ? "aviso de asiento libre" : "avisos de asiento libre"}`
      : null,
    pendingQueueExitsCount > 0
      ? `${pendingQueueExitsCount} ${pendingQueueExitsCount === 1 ? "solicitud de salir de la fila" : "solicitudes de salir de la fila"}`
      : null,
    pendingServiceRequestsCount > 0
      ? `${pendingServiceRequestsCount} ${pendingServiceRequestsCount === 1 ? "solicitud de servicio entre muelles" : "solicitudes de servicio entre muelles"}`
      : null,
  ].filter((part): part is string => part !== null);
  const inTransitTrips = trips.filter((t) => t.status === "IN_TRANSIT");
  const overdueTrips = inTransitTrips.filter((t) => t.overdue);

  const dockRow = post.dockId ? board.rows.find((r) => r.dockId === post.dockId) : null;
  const passengersToday = dockRow?.passengers ?? board.totals.passengers;
  const revenueCentsToday = dockRow?.revenueCents ?? board.totals.revenueCents;
  const tripsToday = dockRow?.trips ?? board.totals.trips;
  const occupancyPct =
    boarding && boarding.passengerCapacity > 0
      ? Math.min(100, Math.round((boarding.occupiedSeats / boarding.passengerCapacity) * 100))
      : 0;

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-brand-accent text-xs font-bold tracking-wider uppercase">
            Tablero del turno{dock ? ` · Muelle ${dock.name}` : ""}
          </p>
          <h1 className="font-heading text-ink mt-0.5 text-2xl font-bold tracking-tight sm:text-3xl">
            Administrador (taquilla)
          </h1>
          {/* Solo la primera letra de la fecha en mayúscula: "Jueves, 3 de diciembre de 2026". */}
          <p className="text-ink-muted mt-0.5 text-sm">
            {admin.fullName} ·{" "}
            {todayDateFormat.format(now).replace(/^\p{L}/u, (letter) => letter.toUpperCase())}
          </p>
        </div>
        <Link
          href="/admin/taquilla"
          className="pressable bg-brand hover:bg-brand-hover inline-flex min-h-11 items-center gap-2 rounded-xl px-5 text-sm font-bold text-white shadow-xs"
        >
          <QrCode className="size-4" aria-hidden="true" />
          Abrir taquilla
        </Link>
      </header>

      {!post.dockId && (
        <div
          role="alert"
          className="border-danger-ink/30 bg-danger-bg text-danger-ink rounded-2xl border p-4 text-sm font-semibold"
        >
          Tu cuenta no tiene un muelle asignado. Pide al superadministrador que te asigne uno.
        </div>
      )}

      {pendingConfirmationsCount > 0 && (
        <section
          role="status"
          aria-label="Confirmaciones pendientes del chofer"
          className="bg-warning-bg text-warning-ink flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-[#c27803] p-4"
        >
          <div className="space-y-0.5">
            <p className="font-heading text-base font-bold">
              Tienes <span className="tabular-nums">{pendingConfirmationsCount}</span>{" "}
              {pendingConfirmationsCount === 1
                ? "solicitud pendiente por confirmar"
                : "solicitudes pendientes por confirmar"}
            </p>
            <p className="text-xs">
              {pendingSummaryParts.join(" · ")}. Confirma en Operación del muelle.
            </p>
          </div>
          <Link
            href="/admin/operacion"
            className="bg-brand hover:bg-brand-hover inline-flex min-h-11 items-center gap-1.5 rounded-xl px-4 text-sm font-bold text-white"
          >
            Revisar en Operación
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </section>
      )}

      {overdueTrips.length > 0 && (
        <section
          role="alert"
          aria-label="Alertas de viajes en tránsito"
          className="border-danger-ink/40 bg-danger-bg text-danger-ink flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 p-4"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            <div className="space-y-0.5">
              <p className="font-heading text-base font-bold">
                Viaje excede el tiempo máximo ({maxTripMinutes} min)
              </p>
              {overdueTrips.map((trip) => (
                <p key={trip.id} className="text-sm">
                  <strong>{trip.vesselName}</strong> ({trip.originDockName} →{" "}
                  {trip.destinationDockName}) lleva{" "}
                  <span className="font-bold tabular-nums">{trip.minutesInTransit} min</span> en
                  tránsito. Confirma con el chofer.
                </p>
              ))}
            </div>
          </div>
          <Link
            href="/admin/operacion"
            className="bg-danger-ink inline-flex min-h-10 items-center rounded-xl px-4 text-sm font-bold text-white"
          >
            Ir a Operación
          </Link>
        </section>
      )}

      {/* KPIs del día del muelle */}
      <section aria-label="Resumen del día" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="border-line rounded-2xl border bg-white p-4 shadow-xs">
          <p className="text-ink-muted text-xs font-semibold">Pasajeros hoy</p>
          <p className="font-heading text-ink mt-1 text-3xl font-bold tabular-nums">
            {passengersToday.toLocaleString("es-MX")}
          </p>
          <p className="text-ink-muted mt-1 text-xs">
            {tripsToday} {tripsToday === 1 ? "viaje iniciado" : "viajes iniciados"}
          </p>
        </div>

        <div className="border-line rounded-2xl border bg-white p-4 shadow-xs">
          <p className="text-ink-muted text-xs font-semibold">Ingresos del muelle hoy</p>
          <p className="font-heading text-ink mt-1 text-3xl font-bold tabular-nums">
            {Money.fromCents(revenueCentsToday).format()}
          </p>
          <p className="text-ink-muted mt-1 text-xs">
            Ingreso neto del día (ventas menos devoluciones)
          </p>
        </div>

        <div className="border-line rounded-2xl border bg-white p-4 shadow-xs">
          <p className="text-ink-muted text-xs font-semibold">Turno de caja</p>
          <p className="font-heading text-brand mt-1 text-2xl font-bold">
            {desk.open ? "Abierto" : "Sin abrir"}
          </p>
          <p className="text-ink-muted mt-1 text-xs">
            {desk.open
              ? `${desk.open.cut.cashTopUps.count} recargas · ${desk.open.cut.ticketSales.count} boletos (arqueo ciego)`
              : "Se abre con tu primera operación en efectivo"}
          </p>
        </div>

        <div className="border-line rounded-2xl border bg-white p-4 shadow-xs">
          <p className="text-ink-muted text-xs font-semibold">Operación ahora</p>
          <p className="font-heading text-ink mt-1 text-3xl font-bold tabular-nums">
            {queuedCount} en fila
          </p>
          <p className="text-ink-muted mt-1 text-xs">
            {inTransitTrips.length}{" "}
            {inTransitTrips.length === 1 ? "embarcación en tránsito" : "embarcaciones en tránsito"}
          </p>
        </div>
      </section>

      {/* Accesos frecuentes */}
      <section aria-label="Accesos rápidos" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Link
          href="/admin/taquilla"
          className="pressable bg-brand hover:bg-brand-hover flex flex-col justify-between gap-3 rounded-2xl p-4 text-white shadow-xs"
        >
          <QrCode className="size-6 text-white/90" aria-hidden="true" />
          <div>
            <p className="font-heading text-base font-bold">Taquilla</p>
            <p className="text-xs text-white/80">Escanear QR y vender boletos</p>
          </div>
        </Link>
        <Link
          href="/admin/recargas"
          className="pressable border-line hover:border-brand flex flex-col justify-between gap-3 rounded-2xl border bg-white p-4 shadow-xs"
        >
          <Wallet className="text-brand-accent size-6" aria-hidden="true" />
          <div>
            <p className="font-heading text-ink text-base font-bold">Recargas</p>
            <p className="text-ink-muted text-xs">Efectivo, reembolsos y ajustes</p>
          </div>
        </Link>
        <Link
          href="/admin/operacion"
          className="pressable border-line hover:border-brand flex flex-col justify-between gap-3 rounded-2xl border bg-white p-4 shadow-xs"
        >
          <Anchor className="text-brand size-6" aria-hidden="true" />
          <div>
            <p className="font-heading text-ink text-base font-bold">Operación</p>
            <p className="text-ink-muted text-xs">Fila, salidas y respaldo</p>
          </div>
        </Link>
        <Link
          href="/admin/caja"
          className="pressable border-line hover:border-brand flex flex-col justify-between gap-3 rounded-2xl border bg-white p-4 shadow-xs"
        >
          <Landmark className="text-brand size-6" aria-hidden="true" />
          <div>
            <p className="font-heading text-ink text-base font-bold">Corte de caja</p>
            <p className="text-ink-muted text-xs">Conteo y cierre de turno</p>
          </div>
        </Link>
      </section>

      {/* Estado en vivo + avisos */}
      <div className="grid gap-6 lg:grid-cols-5">
        <section
          aria-label="Embarcación abordando ahora"
          className="border-line flex flex-col justify-between gap-4 rounded-2xl border bg-white p-5 shadow-xs lg:col-span-3"
        >
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-heading text-ink text-lg font-bold">Embarcación abordando</h2>
              {boarding ? (
                <span className="bg-success-bg text-success-ink rounded-full px-3 py-1 text-xs font-bold">
                  Abordando
                </span>
              ) : (
                <span className="bg-surface text-ink-muted rounded-full px-3 py-1 text-xs font-bold">
                  Sin abordaje activo
                </span>
              )}
            </div>

            {boarding ? (
              <>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <p className="font-heading text-ink text-xl font-bold">
                      {boarding.vesselName} → {boarding.destinationDockName}
                    </p>
                    {boarding.vehicleSpaces.length > 0 && (
                      <p className="text-ink-muted mt-0.5 text-xs">
                        {boarding.vehicleSpaces
                          .map((v) => `${v.label} ${v.occupied}/${v.capacity}`)
                          .join(" · ")}
                      </p>
                    )}
                  </div>
                  <p className="font-heading text-ink text-3xl font-bold tabular-nums">
                    {boarding.occupiedSeats}
                    <span className="text-ink-muted text-base font-semibold">
                      {" "}
                      / {boarding.passengerCapacity} lugares
                    </span>
                  </p>
                </div>

                <div
                  className="bg-surface h-3 w-full overflow-hidden rounded-full"
                  role="progressbar"
                  aria-valuenow={boarding.occupiedSeats}
                  aria-valuemin={0}
                  aria-valuemax={boarding.passengerCapacity}
                  aria-label="Ocupación de la salida actual"
                >
                  <div
                    className="bg-brand-accent h-full rounded-full transition-[width] duration-300"
                    style={{ width: `${occupancyPct}%` }}
                  />
                </div>
              </>
            ) : (
              <p className="text-ink-muted text-sm">
                No hay ninguna embarcación abordando en tu muelle. Forma una en la fila desde
                Operación para comenzar a abordar.
              </p>
            )}
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <Link
              href="/admin/taquilla"
              className="bg-brand hover:bg-brand-hover inline-flex min-h-10 items-center gap-1.5 rounded-xl px-4 text-sm font-bold text-white"
            >
              Ir a Taquilla
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
            {boarding && (
              <Link
                href={`/admin/operacion/${boarding.departureId}`}
                className="border-line text-ink hover:bg-surface inline-flex min-h-10 items-center gap-1.5 rounded-xl border bg-white px-4 text-sm font-bold"
              >
                <Users className="size-4" aria-hidden="true" />
                Lista de pasajeros
              </Link>
            )}
            <Link
              href="/admin/mapa"
              className="border-line text-ink hover:bg-surface inline-flex min-h-10 items-center gap-1.5 rounded-xl border bg-white px-4 text-sm font-bold"
            >
              <MapIcon className="size-4" aria-hidden="true" />
              Mapa en vivo
            </Link>
          </div>
        </section>

        <section
          aria-label="Avisos activos del servicio"
          className="border-line flex flex-col justify-between gap-4 rounded-2xl border bg-white p-5 shadow-xs lg:col-span-2"
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-heading text-ink flex items-center gap-2 text-lg font-bold">
                <Bell className="text-brand-accent size-4" aria-hidden="true" />
                Avisos activos
              </h2>
              <span className="bg-surface text-ink-muted rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums">
                {announcements.length}
              </span>
            </div>

            {announcements.length === 0 ? (
              <p className="text-ink-muted text-sm">
                No hay avisos activos publicados para los pasajeros en este momento.
              </p>
            ) : (
              <ul className="divide-line divide-y">
                {announcements.map((item) => (
                  <li key={item.id} className="py-2.5 first:pt-0 last:pb-0">
                    <p className="text-ink text-sm font-bold">{item.title}</p>
                    <p className="text-ink-muted mt-0.5 line-clamp-2 text-xs">{item.message}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <p className="text-ink-muted text-xs">
            Los avisos y horarios se administran desde Superadministración.
          </p>
        </section>
      </div>
      <HomeBackGuard />
    </main>
  );
}

export default function AdminPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6">
          <SkeletonRegion label="Cargando panel de administración…" className="space-y-6">
            <SkeletonHeader showBack={false} />
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <SkeletonCard lines={2} />
              <SkeletonCard lines={2} />
              <SkeletonCard lines={2} />
              <SkeletonCard lines={2} />
            </div>
            <SkeletonList count={2} lines={2} hasAction />
          </SkeletonRegion>
        </main>
      }
    >
      <AdminDashboardContent />
    </Suspense>
  );
}
