import { ChevronRight, KeyRound } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { getProfileByEmail } from "@/application/account/get-profile";
import { Skeleton, SkeletonCard, SkeletonForm, SkeletonRegion } from "@/components/ui/skeleton";
import { PrismaAccountRepository } from "@/infrastructure/account/prisma-account-repository";
import { PrismaNotificationRepository } from "@/infrastructure/notifications/prisma-notification-repository";
import { requireRole } from "@/lib/auth/require-role";

import { NotificationBell } from "../notification-bell";
import { NotificationPreferencesForm } from "./notification-preferences-form";
import { ProfileForm } from "./profile-form";
import { SignOutEverywhereButton } from "./sign-out-everywhere-button";

export const metadata: Metadata = { title: "Mi cuenta" };

async function AccountContent() {
  const sessionUser = await requireRole("PASSENGER");
  const accountRepo = new PrismaAccountRepository();
  const notifRepo = new PrismaNotificationRepository();
  const [profile, notificationsEnabled] = await Promise.all([
    getProfileByEmail(accountRepo, sessionUser.email),
    notifRepo.isNotificationsEnabled(sessionUser.id),
  ]);

  return (
    <div className="space-y-5">
      <ProfileForm
        profile={{
          id: profile.id,
          email: profile.email,
          fullName: profile.fullName,
          phone: profile.phone,
          photoUrl: profile.photoUrl,
          privacyAcceptedAtIso: profile.privacyAcceptedAt
            ? profile.privacyAcceptedAt.toISOString()
            : null,
        }}
      />

      <NotificationPreferencesForm initialEnabled={notificationsEnabled} />

      <section
        aria-labelledby="account-security-heading"
        className="border-line rounded-2xl border bg-white p-5 shadow-xs"
      >
        <h2 id="account-security-heading" className="font-heading text-ink text-base font-bold">
          Seguridad
        </h2>
        <p className="text-ink-muted mt-1 text-xs leading-relaxed">
          Actualiza tu contraseña periódicamente para mantener protegida tu cuenta y tu saldo.
        </p>
        <Link
          href="/cuenta/cambiar-contrasena"
          className="pressable border-line hover:border-brand/40 focus-visible:ring-brand-accent/40 text-ink mt-3.5 flex min-h-12 w-full cursor-pointer touch-manipulation items-center justify-between gap-3 rounded-xl border bg-white px-4 py-2.5 text-sm font-bold outline-none focus-visible:ring-4"
        >
          <span className="flex items-center gap-2.5">
            <KeyRound className="text-brand-accent size-4 shrink-0" aria-hidden="true" />
            Cambiar contraseña
          </span>
          <ChevronRight className="text-ink-muted size-4 shrink-0" aria-hidden="true" />
        </Link>
        <SignOutEverywhereButton />
      </section>

      <section className="rounded-2xl border border-red-200 bg-white p-5 shadow-xs">
        <h2 className="font-heading text-base font-bold text-red-800">Zona de baja</h2>
        <p className="text-ink-muted mt-1 text-xs leading-relaxed">
          Si ya no deseas usar el servicio, puedes solicitar la cancelación definitiva de tu cuenta
          y la eliminación de tus datos personales.
        </p>
        <Link
          href="/pasajero/cuenta/cancelar"
          className="mt-4 inline-flex items-center justify-center rounded-xl border border-red-300 bg-red-50 px-4 py-2 text-xs font-bold text-red-800 transition hover:bg-red-100"
        >
          Cancelar mi cuenta
        </Link>
      </section>
    </div>
  );
}

function AccountSkeleton() {
  return (
    <SkeletonRegion label="Cargando cuenta…" className="space-y-5">
      <div className="border-line flex items-center gap-4 rounded-2xl border bg-white p-5 shadow-xs">
        <Skeleton className="size-16 shrink-0 rounded-full" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-3.5 w-48" />
          <Skeleton className="h-5 w-24 rounded-full" />
        </div>
      </div>
      <SkeletonForm fields={3} />
      <SkeletonCard lines={2} />
    </SkeletonRegion>
  );
}

export default function PassengerAccountPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 py-6">
      <header className="mb-5 flex items-center justify-between gap-3">
        <div>
          <Link href="/pasajero" className="text-brand text-xs font-bold hover:underline">
            ← Volver a Pasajero
          </Link>
          <h1 className="font-heading text-ink mt-1 text-2xl font-bold">Mi cuenta</h1>
        </div>
        <NotificationBell />
      </header>

      <Suspense fallback={<AccountSkeleton />}>
        <AccountContent />
      </Suspense>
    </main>
  );
}
