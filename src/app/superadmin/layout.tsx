import { KeyRound, Monitor } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";

import { LogoutButton } from "@/components/logout-button";
import { SectionLoading } from "@/components/section-loading";
import { CHANGE_PASSWORD_PATH } from "@/domain/auth/roles";
import { prisma } from "@/infrastructure/db/prisma";
import { getCurrentSessionDeviceId, getCurrentUser } from "@/lib/auth/auth";

import { SuperadminNav } from "./superadmin-nav";

async function SuperadminTopBarContent() {
  const user = await getCurrentUser();
  if (!user) {
    return (
      <div className="flex items-center gap-3">
        <LogoutButton variant="topbar" />
      </div>
    );
  }

  const deviceId = await getCurrentSessionDeviceId(user.id);
  const device = deviceId
    ? await prisma.authorizedDevice.findUnique({
        where: { id: deviceId },
        select: { name: true },
      })
    : null;

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-white/90 sm:gap-3 sm:text-sm">
      {device && (
        <span className="hidden items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-xs md:inline-flex">
          <Monitor className="size-3.5 text-white/80" aria-hidden="true" />
          <span className="max-w-[180px] truncate font-semibold text-white">{device.name}</span>
        </span>
      )}
      <span className="max-w-[180px] truncate font-semibold text-white">{user.fullName}</span>
      <Link
        href={CHANGE_PASSWORD_PATH}
        className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-white/25 px-2.5 text-xs font-bold text-white/95 transition-colors duration-150 hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:outline-none"
      >
        <KeyRound className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="hidden sm:inline">Contraseña</span>
        <span className="sr-only sm:hidden">Cambiar contraseña</span>
      </Link>
      <LogoutButton variant="topbar" />
    </div>
  );
}

async function SuperadminSideNav() {
  const user = await getCurrentUser();
  const pendingDevicesCount = user
    ? await prisma.authorizedDevice.count({ where: { status: "PENDING" } })
    : 0;

  return <SuperadminNav pendingDevicesCount={pendingDevicesCount} />;
}

export default function SuperadminLayout({ children }: LayoutProps<"/superadmin">) {
  return (
    <div className="theme-super bg-surface flex min-h-screen flex-1 flex-col">
      <header className="bg-super sticky top-0 z-30 border-b border-white/15 text-white shadow-xs print:hidden">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/superadmin"
              className="font-heading shrink-0 rounded text-base font-bold tracking-tight text-white outline-none focus-visible:ring-2 focus-visible:ring-white/70 sm:text-lg"
            >
              Paso de Lanchas · Superadministración
            </Link>
          </div>
          <Suspense
            fallback={
              /* Sin botones ni enlaces reales en el esqueleto para evitar clics perdidos al hidratar. */
              <div aria-hidden="true" className="flex items-center gap-2.5">
                <div className="h-6 w-28 animate-pulse rounded-full bg-white/15" />
                <div className="h-10 w-24 animate-pulse rounded-lg bg-white/15" />
                <div className="h-10 w-28 animate-pulse rounded-xl bg-white/15" />
              </div>
            }
          >
            <SuperadminTopBarContent />
          </Suspense>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col lg:flex-row">
        <Suspense
          fallback={
            <aside
              aria-hidden="true"
              className="border-line border-b bg-white lg:w-60 lg:shrink-0 lg:border-r lg:border-b-0"
            />
          }
        >
          <SuperadminSideNav />
        </Suspense>
        <div className="min-w-0 flex-1">
          <Suspense fallback={<SectionLoading />}>{children}</Suspense>
        </div>
      </div>
    </div>
  );
}
