import { systemClock } from "@/application/shared/ports";
import { createReturnDeparture } from "@/application/departures/create-return-departure";
import { createFinishTrip } from "@/application/trips/finish-trip";
import { prisma } from "@/infrastructure/db/prisma";
import { PrismaDepartureRepository } from "@/infrastructure/departures/prisma-departure-repository";
import { prismaAuditLogger } from "@/infrastructure/audit/prisma-audit-logger";
import { PrismaTripRepository } from "./prisma-trip-repository";

/** Arma "terminar viaje": permisos propios + cierre y regreso del módulo de salidas. */
export function composeFinishTrip() {
  const queueReturn = createReturnDeparture(
    new PrismaDepartureRepository(prisma),
    systemClock,
    prismaAuditLogger(prisma),
  );
  return createFinishTrip(new PrismaTripRepository(prisma), queueReturn);
}
