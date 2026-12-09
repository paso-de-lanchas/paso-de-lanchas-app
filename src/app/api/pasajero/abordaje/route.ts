import { createPrismaBoardingQueries } from "@/infrastructure/boarding/prisma-boarding-queries";
import { requireApiRole } from "@/lib/auth/require-role";

/** Abordaje vigente del pasajero de la sesión (RF-051). Solo lee los suyos. */
export async function GET() {
  const auth = await requireApiRole("PASSENGER");
  if (!auth.ok) return auth.response;

  const queries = createPrismaBoardingQueries();
  const [boarding, trips] = await Promise.all([
    queries.findCurrentPassengerBoarding(auth.user.id),
    queries.findActivePassengerTrips(auth.user.id),
  ]);
  return Response.json({ boarding, trips }, { headers: { "Cache-Control": "no-store" } });
}
