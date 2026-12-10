import type { Metadata } from "next";
import { Suspense } from "react";

import { SkeletonCard, SkeletonForm, SkeletonList, SkeletonRegion } from "@/components/ui/skeleton";
import {
  formatAnnouncementDateTime,
  isAnnouncementActive,
} from "@/domain/announcements/announcement";
import { uuidSchema } from "@/domain/shared/validators";
import { PrismaAnnouncementRepository } from "@/infrastructure/announcements/prisma-announcement-repository";
import { prisma } from "@/infrastructure/db/prisma";
import { PrismaScheduleIncidentRepository } from "@/infrastructure/schedule/prisma-schedule-incident-repository";
import { requireRole } from "@/lib/auth/require-role";

import { type AdminAnnouncementItemView, AnnouncementManager } from "./announcement-manager";
import { type ActiveOverrideView, SchedulePanel, type ServiceHourDayView } from "./schedule-panel";

export const metadata: Metadata = { title: "Avisos y horario | Superadministrador" };

const WEEKDAY_ORDER: Array<{
  weekday: number;
  label: string;
  defaultOpen: string;
  defaultClose: string;
}> = [
  { weekday: 1, label: "Lunes", defaultOpen: "06:00", defaultClose: "21:00" },
  { weekday: 2, label: "Martes", defaultOpen: "06:00", defaultClose: "21:00" },
  { weekday: 3, label: "Miércoles", defaultOpen: "06:00", defaultClose: "21:00" },
  { weekday: 4, label: "Jueves", defaultOpen: "06:00", defaultClose: "21:00" },
  { weekday: 5, label: "Viernes", defaultOpen: "06:00", defaultClose: "21:00" },
  { weekday: 6, label: "Sábado", defaultOpen: "06:00", defaultClose: "20:00" },
  { weekday: 0, label: "Domingo", defaultOpen: "07:00", defaultClose: "20:00" },
];

function formatTimeHHMM(value: string | Date): string {
  if (value instanceof Date) {
    const h = String(value.getUTCHours()).padStart(2, "0");
    const m = String(value.getUTCMinutes()).padStart(2, "0");
    return `${h}:${m}`;
  }
  return value.slice(0, 5);
}

interface SuperadminAnnouncementsPageProps {
  searchParams: Promise<{ muelle?: string }>;
}

async function AnnouncementsAndScheduleContent({ searchParams }: SuperadminAnnouncementsPageProps) {
  await requireRole("SUPERADMIN");
  const params = await searchParams;
  const announcementRepo = new PrismaAnnouncementRepository();
  const scheduleRepo = new PrismaScheduleIncidentRepository(prisma);
  const now = new Date();

  const [docks, records] = await Promise.all([
    announcementRepo.listDocks(),
    announcementRepo.listAdminAnnouncements(),
  ]);

  const parsedDockParam = uuidSchema().safeParse(params.muelle);
  const selectedDock =
    (parsedDockParam.success ? docks.find((d) => d.id === parsedDockParam.data) : undefined) ??
    docks[0] ??
    null;

  const selectedDockId = selectedDock?.id ?? null;
  const selectedDockName = selectedDock?.name ?? null;

  const [serviceHours, activeOverrides] = await Promise.all([
    selectedDockId ? scheduleRepo.listServiceHoursByDock(selectedDockId) : Promise.resolve([]),
    prisma.dockServiceOverride.findMany({
      where: {
        startsAt: { lte: now },
        OR: [{ endsAt: null }, { endsAt: { gt: now } }],
      },
      orderBy: { startsAt: "desc" },
    }),
  ]);

  const hoursMap = new Map(serviceHours.map((h) => [h.weekday, h]));
  const days: ServiceHourDayView[] = WEEKDAY_ORDER.map((item) => {
    const existing = hoursMap.get(item.weekday);
    return {
      weekday: item.weekday,
      label: item.label,
      opensAt: existing ? formatTimeHHMM(existing.opensAt) : item.defaultOpen,
      closesAt: existing ? formatTimeHHMM(existing.closesAt) : item.defaultClose,
    };
  });

  const suspensionRow = activeOverrides.find((o) => o.type === "SUSPENSION");
  const activeSuspension: ActiveOverrideView | null = suspensionRow
    ? {
        id: suspensionRow.id,
        type: "SUSPENSION",
        reason: suspensionRow.reason,
        startsAtLabel: formatAnnouncementDateTime(suspensionRow.startsAt),
      }
    : null;

  const extraRow = activeOverrides.find((o) => o.type === "EXTRA_SERVICE");
  const activeExtraService: ActiveOverrideView | null = extraRow
    ? {
        id: extraRow.id,
        type: "EXTRA_SERVICE",
        reason: extraRow.reason,
        startsAtLabel: formatAnnouncementDateTime(extraRow.startsAt),
      }
    : null;

  const announcements: AdminAnnouncementItemView[] = records.map((item) => {
    const status = isAnnouncementActive(item, now)
      ? "ACTIVE"
      : item.startsAt.getTime() > now.getTime()
        ? "SCHEDULED"
        : "ENDED";

    return {
      id: item.id,
      scopeLabel: item.dockName ? `Muelle ${item.dockName}` : "General (todos los muelles)",
      icon: item.icon,
      title: item.title,
      message: item.message,
      startsAtLabel: formatAnnouncementDateTime(item.startsAt),
      endsAtLabel: item.endsAt ? formatAnnouncementDateTime(item.endsAt) : null,
      createdByName: item.createdByName,
      status,
      canClose: status === "ACTIVE",
    };
  });

  return (
    <div className="grid items-start gap-6 lg:grid-cols-12">
      <div className="lg:col-span-5">
        <SchedulePanel
          docks={docks}
          dockId={selectedDockId}
          dockName={selectedDockName}
          days={days}
          activeSuspension={activeSuspension}
          activeExtraService={activeExtraService}
        />
      </div>
      <div className="lg:col-span-7">
        <AnnouncementManager docks={docks} announcements={announcements} />
      </div>
    </div>
  );
}

export default function SuperadminAnnouncementsPage({
  searchParams,
}: SuperadminAnnouncementsPageProps) {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6">
      <header>
        <p className="text-brand-accent text-xs font-bold tracking-wider uppercase">
          Horario de servicio y comunicados
        </p>
        <h1 className="font-heading text-ink mt-0.5 text-2xl font-bold tracking-tight sm:text-3xl">
          Avisos y horario
        </h1>
        <p className="text-ink-muted mt-0.5 text-sm">
          Administra el horario semanal por muelle, suspensiones, servicio extraordinario y los
          avisos visibles para los pasajeros.
        </p>
      </header>

      <Suspense
        fallback={
          <SkeletonRegion label="Cargando horario y avisos…" className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <SkeletonCard lines={7} hasAction />
            </div>
            <div className="space-y-6 lg:col-span-7">
              <SkeletonForm fields={4} />
              <SkeletonList count={2} lines={2} />
            </div>
          </SkeletonRegion>
        }
      >
        <AnnouncementsAndScheduleContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
