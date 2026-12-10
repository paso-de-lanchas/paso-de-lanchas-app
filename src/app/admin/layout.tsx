import Link from "next/link";
import { Suspense } from "react";

import { LogoutButton } from "@/components/logout-button";
import { SectionLoading } from "@/components/section-loading";
import { areaLabel } from "@/domain/auth/staff-area";
import { prisma } from "@/infrastructure/db/prisma";
import { getCurrentStaffPost, getCurrentUser } from "@/lib/auth/auth";

import { AdminNav } from "./admin-nav";
import { AdminNotificationBell } from "./admin-notification-bell";
import { AdminNotificationsProvider } from "./admin-notifications-context";

async function AdminTopBarInfo() {
  const user = await getCurrentUser();
  if (!user) {
    return (
      <div className="flex items-center gap-3">
        <LogoutButton variant="topbar" />
      </div>
    );
  }

  const post = await getCurrentStaffPost(user.id);
  const [dock, device] = await Promise.all([
    post.dockId
      ? prisma.dock.findUnique({ where: { id: post.dockId }, select: { name: true } })
      : null,
    post.deviceId
      ? prisma.authorizedDevice.findUnique({
          where: { id: post.deviceId },
          select: { name: true },
        })
      : null,
  ]);

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {dock && (
          <span className="bg-brand-accent rounded-full px-3 py-1 text-xs font-bold text-white sm:text-sm">
            Muelle {dock.name}
          </span>
        )}
        {post.area && (
          <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-bold text-white sm:text-sm">
            {areaLabel(post.area)}
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs text-white/85 sm:gap-3 sm:text-sm">
        {device && (
          <span className="hidden md:inline">
            Computadora: <strong className="font-semibold text-white">{device.name}</strong>
          </span>
        )}
        <span className="max-w-[180px] truncate font-semibold text-white">{user.fullName}</span>
        <AdminNotificationBell />
        <LogoutButton variant="topbar" />
      </div>
    </div>
  );
}

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <AdminNotificationsProvider>
      <div className="bg-surface flex min-h-screen flex-1 flex-col">
        <header className="bg-brand sticky top-0 z-30 border-b border-white/15 text-white shadow-xs print:hidden">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-6">
            <div className="flex items-center gap-3">
              <Link
                href="/admin"
                className="font-heading rounded text-base font-bold tracking-tight text-white outline-none focus-visible:ring-2 focus-visible:ring-white/60 sm:text-lg"
              >
                Paso de Lanchas · Administración
              </Link>
            </div>
            <Suspense
              fallback={
                // Sin botón real aquí: un clic en el botón del esqueleto se perdía al llegar la barra.
                <div aria-hidden="true" className="flex items-center gap-3">
                  <div className="h-6 w-28 animate-pulse rounded-full bg-white/15" />
                  <div className="h-10 w-10 animate-pulse rounded-xl bg-white/15" />
                  <div className="h-9 w-28 animate-pulse rounded-xl bg-white/15" />
                </div>
              }
            >
              <AdminTopBarInfo />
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
            <AdminNav />
          </Suspense>
          <div className="min-w-0 flex-1">
            {/* Con cacheComponents, las páginas que leen la sesión fuera de su propio <Suspense>
                (p. ej. /admin/flota) necesitan este límite; sin él truenan con "uncached data". */}
            <Suspense fallback={<SectionLoading />}>{children}</Suspense>
          </div>
        </div>
      </div>
    </AdminNotificationsProvider>
  );
}
