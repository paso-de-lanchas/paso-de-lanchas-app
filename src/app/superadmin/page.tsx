import {
  AlertTriangle,
  ArrowRight,
  BadgePercent,
  BarChart3,
  Bell,
  DollarSign,
  Laptop,
  Lock,
  ScrollText,
  ShieldAlert,
  Ship,
  UserCheck,
  Users,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { HomeBackGuard } from "@/components/navigation/home-back-guard";
import {
  SkeletonCard,
  SkeletonHeader,
  SkeletonList,
  SkeletonRegion,
} from "@/components/ui/skeleton";
import {
  auditActionCategory,
  auditActionLabel,
  redactAuditDetails,
  summarizeAuditDetails,
} from "@/domain/audit/audit-log";
import { effectiveStaffStatus, STAFF_ROLES } from "@/domain/staff/staff-rules";
import { prisma } from "@/infrastructure/db/prisma";
import { requireRole } from "@/lib/auth/require-role";

import { AUDIT_CATEGORY_STYLE, formatRecentDateTime } from "./labels";

export const metadata: Metadata = { title: "Superadministrador" };

const todayFormat = new Intl.DateTimeFormat("es-MX", {
  timeZone: "America/Mexico_City",
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});

async function SuperadminDashboard() {
  const user = await requireRole("SUPERADMIN");
  const now = new Date();
  const last24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);

  const [pendingDevices, staffUsers, failedLogins24h, recentLogs, pendingDiscountsCount] =
    await Promise.all([
      prisma.authorizedDevice.findMany({
        where: { status: "PENDING" },
        orderBy: { requestedAt: "desc" },
        take: 5,
        select: {
          id: true,
          name: true,
          requestedAt: true,
          requestedBy: { select: { fullName: true, role: true } },
        },
      }),
      prisma.user.findMany({
        where: { role: { in: [...STAFF_ROLES] }, deletedAt: null },
        select: {
          id: true,
          role: true,
          status: true,
          mustChangePassword: true,
          lockedUntil: true,
        },
      }),
      prisma.auditLog.count({
        where: {
          action: { in: ["LOGIN_FAILED", "LOGIN_REJECTED_LOCKED", "LOGIN_REJECTED_DEVICE"] },
          createdAt: { gte: last24h },
        },
      }),
      prisma.auditLog.findMany({
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 8,
        select: {
          id: true,
          createdAt: true,
          action: true,
          details: true,
          user: { select: { fullName: true, email: true } },
        },
      }),
      prisma.discountRequest.count({
        where: { status: "PENDING" },
      }),
    ]);

  let activeStaff = 0;
  let lockedStaff = 0;
  let pendingFirstAccess = 0;
  let inactiveStaff = 0;
  let adminsCount = 0;
  let driversCount = 0;

  for (const s of staffUsers) {
    if (s.role === "ADMIN") adminsCount += 1;
    else if (s.role === "DRIVER") driversCount += 1;

    const eff = effectiveStaffStatus(s, now);
    if (eff === "ACTIVE") activeStaff += 1;
    else if (eff === "LOCKED") lockedStaff += 1;
    else if (eff === "PENDING_FIRST_ACCESS") pendingFirstAccess += 1;
    else inactiveStaff += 1;
  }

  const todayText = todayFormat.format(now).replace(/^\p{L}/u, (letter) => letter.toUpperCase());

  return (
    <main className="mx-auto flex w-full max-w-[1360px] flex-col gap-6 px-4 py-6 sm:px-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-super text-xs font-bold tracking-wider uppercase">
            Control de acceso y auditoría
          </p>
          <h1 className="font-heading text-ink mt-0.5 text-2xl font-bold tracking-tight sm:text-3xl">
            Superadministrador
          </h1>
          <p className="text-ink-muted mt-0.5 text-sm">
            {user.fullName} · {todayText}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/superadmin/personal"
            className="pressable bg-super hover:bg-super-hover inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-bold text-white shadow-xs"
          >
            <Users className="size-4" aria-hidden="true" />
            Gestionar cuentas
          </Link>
          <Link
            href="/superadmin/computadoras"
            className="border-line-strong text-ink hover:bg-surface inline-flex min-h-11 items-center gap-2 rounded-xl border bg-white px-4 text-sm font-bold"
          >
            <Laptop className="size-4" aria-hidden="true" />
            Computadoras
          </Link>
        </div>
      </header>

      {/* Alertas accionables */}
      {pendingDevices.length > 0 && (
        <section
          aria-label="Solicitudes de computadora pendientes"
          className="bg-warning-bg text-warning-ink flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#9a5b00]/30 p-4"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            <div className="space-y-0.5">
              <p className="font-heading text-base font-bold">
                {pendingDevices.length}{" "}
                {pendingDevices.length === 1
                  ? "solicitud de computadora pendiente"
                  : "solicitudes de computadora pendientes"}
              </p>
              <p className="text-sm">
                Última solicitud: <strong>{pendingDevices[0].requestedBy.fullName}</strong> (
                {formatRecentDateTime(pendingDevices[0].requestedAt, now)}). Aprueba o rechaza para
                habilitar su acceso.
              </p>
            </div>
          </div>
          <Link
            href="/superadmin/computadoras"
            className="pressable inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#5c3900] px-4 text-sm font-bold text-white"
          >
            Revisar solicitudes
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </section>
      )}

      {lockedStaff > 0 && (
        <section
          aria-label="Cuentas bloqueadas"
          className="bg-danger-bg text-danger-ink flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#7a1414]/25 p-4"
        >
          <div className="flex items-start gap-3">
            <Lock className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            <div className="space-y-0.5">
              <p className="font-heading text-base font-bold">
                {lockedStaff}{" "}
                {lockedStaff === 1
                  ? "cuenta del personal bloqueada"
                  : "cuentas del personal bloqueadas"}
              </p>
              <p className="text-sm">
                Se alcanzó el límite de intentos fallidos. Puedes desbloquearla o restablecer su
                acceso desde Cuentas.
              </p>
            </div>
          </div>
          <Link
            href="/superadmin/personal?estado=LOCKED"
            className="pressable bg-danger-ink inline-flex min-h-10 items-center gap-1.5 rounded-xl px-4 text-sm font-bold text-white"
          >
            Ver bloqueadas
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </section>
      )}

      {/* KPIs */}
      <section
        aria-label="Resumen de seguridad"
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <Link
          href="/superadmin/computadoras"
          className="border-line hover:border-super rounded-2xl border bg-white p-4 shadow-xs transition-colors"
        >
          <p className="text-ink-muted text-xs font-semibold">Solicitudes pendientes</p>
          <p className="font-heading text-ink mt-1 text-3xl font-bold tabular-nums">
            {pendingDevices.length}
          </p>
          <p className="text-ink-muted mt-1 text-xs">
            {pendingDevices.length === 0 ? "Todo al día" : "Computadoras esperando aprobación"}
          </p>
        </Link>

        <Link
          href="/superadmin/personal?estado=LOCKED"
          className="border-line hover:border-super rounded-2xl border bg-white p-4 shadow-xs transition-colors"
        >
          <p className="text-ink-muted text-xs font-semibold">Cuentas bloqueadas</p>
          <p
            className={`font-heading mt-1 text-3xl font-bold tabular-nums ${lockedStaff > 0 ? "text-danger-ink" : "text-ink"}`}
          >
            {lockedStaff}
          </p>
          <p className="text-ink-muted mt-1 text-xs">
            {pendingFirstAccess} pendiente{pendingFirstAccess === 1 ? "" : "s"} de primer acceso
          </p>
        </Link>

        <Link
          href="/superadmin/personal"
          className="border-line hover:border-super rounded-2xl border bg-white p-4 shadow-xs transition-colors"
        >
          <p className="text-ink-muted text-xs font-semibold">Personal registrado</p>
          <p className="font-heading text-ink mt-1 text-3xl font-bold tabular-nums">
            {staffUsers.length}
          </p>
          <p className="text-ink-muted mt-1 text-xs tabular-nums">
            {adminsCount} admin · {driversCount} choferes · {activeStaff} activas · {inactiveStaff}{" "}
            bajas
          </p>
        </Link>

        <Link
          href="/superadmin/bitacora?categoria=ACCESS"
          className="border-line hover:border-super rounded-2xl border bg-white p-4 shadow-xs transition-colors"
        >
          <p className="text-ink-muted text-xs font-semibold">Accesos fallidos (24 h)</p>
          <p
            className={`font-heading mt-1 text-3xl font-bold tabular-nums ${failedLogins24h > 0 ? "text-warning-ink" : "text-ink"}`}
          >
            {failedLogins24h}
          </p>
          <p className="text-ink-muted mt-1 text-xs">Intentos rechazados o contraseñas erróneas</p>
        </Link>
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Últimos eventos de la bitácora */}
        <section
          aria-label="Últimos eventos de la bitácora"
          className="border-line flex flex-col justify-between gap-4 rounded-2xl border bg-white p-5 shadow-xs lg:col-span-2"
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-heading text-ink flex items-center gap-2 text-lg font-bold">
                <ScrollText className="text-super size-5" aria-hidden="true" />
                Últimos eventos en la bitácora
              </h2>
              <Link
                href="/superadmin/bitacora"
                className="text-super inline-flex items-center gap-1 text-sm font-bold hover:underline"
              >
                Ver bitácora completa
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </div>

            {recentLogs.length === 0 ? (
              <p className="text-ink-muted text-sm">Aún no hay eventos registrados.</p>
            ) : (
              <ul className="divide-line divide-y text-sm">
                {recentLogs.map((log) => {
                  const category = auditActionCategory(log.action);
                  const summary = summarizeAuditDetails(
                    log.action,
                    redactAuditDetails(log.details),
                  );
                  return (
                    <li
                      key={log.id.toString()}
                      className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-bold whitespace-nowrap ${AUDIT_CATEGORY_STYLE[category]}`}
                          >
                            {auditActionLabel(log.action)}
                          </span>
                          <span className="text-ink font-semibold">
                            {log.user?.fullName ?? "Sistema"}
                          </span>
                        </div>
                        {summary !== "—" && (
                          <p className="text-ink-muted truncate text-xs">{summary}</p>
                        )}
                      </div>
                      <span className="text-ink-muted text-xs whitespace-nowrap tabular-nums">
                        {formatRecentDateTime(log.createdAt, now)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>

        {/* Accesos y secciones de administración permitidas */}
        <div className="flex flex-col gap-4">
          <section
            aria-label="Secciones de superadministración"
            className="border-line flex flex-col gap-2.5 rounded-2xl border bg-white p-5 shadow-xs"
          >
            <h2 className="font-heading text-ink text-lg font-bold">Módulos principales</h2>
            <Link
              href="/superadmin/personal"
              className="border-line hover:border-super flex items-center justify-between rounded-xl border px-3.5 py-3 transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <Users className="text-super size-4 shrink-0" aria-hidden="true" />
                <span>
                  <span className="text-ink block text-sm font-bold">Cuentas del personal</span>
                  <span className="text-ink-muted block text-xs">
                    Alta con invitación, bloqueos y bajas
                  </span>
                </span>
              </span>
              <ArrowRight className="text-ink-muted size-4 shrink-0" aria-hidden="true" />
            </Link>
            <Link
              href="/superadmin/computadoras"
              className="border-line hover:border-super flex items-center justify-between rounded-xl border px-3.5 py-3 transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <Laptop className="text-super size-4 shrink-0" aria-hidden="true" />
                <span>
                  <span className="text-ink block text-sm font-bold">Computadoras autorizadas</span>
                  <span className="text-ink-muted block text-xs">
                    Aprobar, renombrar o revocar equipos
                  </span>
                </span>
              </span>
              <ArrowRight className="text-ink-muted size-4 shrink-0" aria-hidden="true" />
            </Link>
            <Link
              href="/superadmin/bitacora"
              className="border-line hover:border-super flex items-center justify-between rounded-xl border px-3.5 py-3 transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <ShieldAlert className="text-super size-4 shrink-0" aria-hidden="true" />
                <span>
                  <span className="text-ink block text-sm font-bold">Bitácora de auditoría</span>
                  <span className="text-ink-muted block text-xs">
                    Registro inmutable con filtros y CSV
                  </span>
                </span>
              </span>
              <ArrowRight className="text-ink-muted size-4 shrink-0" aria-hidden="true" />
            </Link>
          </section>

          <section
            aria-label="Consultas de administración del muelle"
            className="border-line flex flex-col gap-2.5 rounded-2xl border bg-white p-5 shadow-xs"
          >
            <h2 className="font-heading text-ink text-base font-bold">Administración del muelle</h2>
            <p className="text-ink-muted text-xs">
              Vistas operativas habilitadas para tu rol de superadministrador.
            </p>
            <div className="grid grid-cols-1 gap-2">
              <Link
                href="/superadmin/reportes"
                className="border-line hover:border-brand text-ink flex items-center justify-between rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors"
              >
                <span className="flex items-center gap-2">
                  <BarChart3 className="text-brand-accent size-4" aria-hidden="true" />
                  Reportes de ambos muelles
                </span>
                <ArrowRight className="text-ink-muted size-4" aria-hidden="true" />
              </Link>
              <Link
                href="/superadmin/flota"
                className="border-line hover:border-brand text-ink flex items-center justify-between rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors"
              >
                <span className="flex items-center gap-2">
                  <Ship className="text-brand size-4" aria-hidden="true" />
                  Flota de embarcaciones
                </span>
                <ArrowRight className="text-ink-muted size-4" aria-hidden="true" />
              </Link>
              <Link
                href="/superadmin/choferes"
                className="border-line hover:border-brand text-ink flex items-center justify-between rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors"
              >
                <span className="flex items-center gap-2">
                  <UserCheck className="text-brand size-4" aria-hidden="true" />
                  Choferes y asignaciones
                </span>
                <ArrowRight className="text-ink-muted size-4" aria-hidden="true" />
              </Link>
              <Link
                href="/superadmin/tarifas"
                className="border-line hover:border-brand text-ink flex items-center justify-between rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors"
              >
                <span className="flex items-center gap-2">
                  <DollarSign className="text-brand size-4" aria-hidden="true" />
                  Tarifas vigentes e historial
                </span>
                <ArrowRight className="text-ink-muted size-4" aria-hidden="true" />
              </Link>
              <Link
                href="/superadmin/descuentos"
                className="border-line hover:border-brand text-ink flex items-center justify-between rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors"
              >
                <span className="flex items-center gap-2">
                  <BadgePercent className="text-brand size-4" aria-hidden="true" />
                  Descuentos Estudiante e INAPAM
                </span>
                <span className="flex items-center gap-2">
                  {pendingDiscountsCount > 0 && (
                    <span className="bg-sun text-ink rounded-full px-2 py-0.5 text-xs font-bold tabular-nums">
                      {pendingDiscountsCount}
                    </span>
                  )}
                  <ArrowRight className="text-ink-muted size-4" aria-hidden="true" />
                </span>
              </Link>
              <Link
                href="/superadmin/avisos"
                className="border-line hover:border-brand text-ink flex items-center justify-between rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors"
              >
                <span className="flex items-center gap-2">
                  <Bell className="text-brand size-4" aria-hidden="true" />
                  Avisos y horario de servicio
                </span>
                <ArrowRight className="text-ink-muted size-4" aria-hidden="true" />
              </Link>
            </div>
          </section>
        </div>
      </div>
      <HomeBackGuard />
    </main>
  );
}

export default function SuperadminPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-[1360px] px-4 py-6 sm:px-6">
          <SkeletonRegion label="Cargando panel de superadministración…" className="space-y-6">
            <SkeletonHeader showBack={false} />
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <SkeletonCard lines={2} />
              <SkeletonCard lines={2} />
              <SkeletonCard lines={2} />
              <SkeletonCard lines={2} />
            </div>
            <SkeletonList count={3} lines={2} />
          </SkeletonRegion>
        </main>
      }
    >
      <SuperadminDashboard />
    </Suspense>
  );
}
