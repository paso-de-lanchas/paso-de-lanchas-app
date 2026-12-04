import { systemClock } from "@/application/shared/ports";
import { toDriverTodayTripsView, toDriverVesselView } from "@/application/trips/driver-views";
import { createListDriverTodayTrips } from "@/application/trips/list-driver-today-trips";
import { createListMyVessels } from "@/application/trips/list-my-vessels";
import { prisma } from "@/infrastructure/db/prisma";
import { PrismaDriverTodayTripsReader } from "@/infrastructure/trips/prisma-driver-today-trips-reader";
import { PrismaDriverVesselsReader } from "@/infrastructure/trips/prisma-driver-vessels-reader";
import { requireApiRole } from "@/lib/auth/require-role";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * Estado actualizado de las embarcaciones asignadas al chofer de la sesión y sus viajes de hoy.
 * Se consulta cada ~10 s mientras la pantalla `/chofer` está visible.
 */
export async function GET() {
  const auth = await requireApiRole("DRIVER");
  if (!auth.ok) return auth.response;

  const listMyVessels = createListMyVessels(new PrismaDriverVesselsReader(prisma));
  const listDriverTodayTrips = createListDriverTodayTrips(
    new PrismaDriverTodayTripsReader(prisma),
    systemClock,
  );

  const [vessels, todaySummary] = await Promise.all([
    listMyVessels(auth.user.id),
    listDriverTodayTrips(auth.user.id),
  ]);

  return Response.json(
    {
      vessels: vessels.map(toDriverVesselView),
      todayTrips: toDriverTodayTripsView(todaySummary),
    },
    { headers: NO_STORE },
  );
}
