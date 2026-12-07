import type { DriverDockStatusView } from "@/application/trips/driver-views";
import { evaluateServiceOpen } from "@/domain/schedule/service-hours";
import type { PrismaClient } from "@/generated/prisma/client";
import { PrismaScheduleIncidentRepository } from "@/infrastructure/schedule/prisma-schedule-incident-repository";

function formatOpensAt(opensAt: Date | string): string {
  if (opensAt instanceof Date) {
    const hh = String(opensAt.getUTCHours()).padStart(2, "0");
    const mm = String(opensAt.getUTCMinutes()).padStart(2, "0");
    return `${hh}:${mm}`;
  }
  return opensAt.slice(0, 5);
}

function mexicoWeekday(now: Date): number {
  const short = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Mexico_City",
    weekday: "short",
  }).format(now);
  const map: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return map[short] ?? 1;
}

/**
 * Devuelve los muelles ordenados con su estado de horario de servicio actual (plain objects).
 */
export async function listDriverDocksStatus(
  prisma: PrismaClient,
  now: Date,
): Promise<DriverDockStatusView[]> {
  const docks = await prisma.dock.findMany({
    orderBy: { code: "asc" },
    select: { id: true, code: true, name: true },
  });
  const scheduleRepo = new PrismaScheduleIncidentRepository(prisma);
  const today = mexicoWeekday(now);

  return Promise.all(
    docks.map(async (dock) => {
      const [hours, overrides] = await Promise.all([
        scheduleRepo.listServiceHoursByDock(dock.id),
        scheduleRepo.listActiveOverridesByDock(dock.id, now),
      ]);
      const status = evaluateServiceOpen(hours, overrides, now);
      const todayHour = hours.find((h) => h.weekday === today);
      const tomorrowHour = hours.find((h) => h.weekday === (today + 1) % 7);
      const refHour = todayHour ?? tomorrowHour;
      return {
        id: dock.id,
        code: dock.code,
        name: dock.name,
        open: status.open,
        opensAtLabel: refHour ? formatOpensAt(refHour.opensAt) : null,
        reason: status.reason ?? null,
      };
    }),
  );
}
