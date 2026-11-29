import { createRecordLocation } from "@/application/trips/record-location";
import { systemClock } from "@/application/shared/ports";
import { DomainError } from "@/domain/shared/domain-error";
import { prisma } from "@/infrastructure/db/prisma";
import { PrismaLocationStore } from "@/infrastructure/trips/prisma-location-store";
import { PrismaTripRepository } from "@/infrastructure/trips/prisma-trip-repository";
import { requireApiRole } from "@/lib/auth/require-role";

// 50 puntos pesan unos 10 KB. Con este tope nadie manda cuerpos enormes.
const MAX_BODY_CHARS = 100_000;

const STATUS_BY_CODE: Record<string, number> = {
  INVALID_LOCATION_INPUT: 400,
  VESSEL_ACCESS_DENIED: 403,
  DEPARTURE_NOT_FOUND: 404,
  DEPARTURE_NOT_IN_TRANSIT: 409,
  LOCATION_RATE_LIMITED: 429,
};

const NO_STORE = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  const auth = await requireApiRole("DRIVER");
  if (!auth.ok) return auth.response;

  const raw = await request.text();
  if (raw.length > MAX_BODY_CHARS) {
    return Response.json({ error: "PAYLOAD_TOO_LARGE" }, { status: 413, headers: NO_STORE });
  }

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return Response.json({ error: "INVALID_JSON" }, { status: 400, headers: NO_STORE });
  }
  const { departureId, points } = (body ?? {}) as { departureId?: unknown; points?: unknown };

  const recordLocation = createRecordLocation(
    new PrismaTripRepository(prisma),
    new PrismaLocationStore(prisma),
    systemClock,
  );

  try {
    const result = await recordLocation({
      driverId: auth.user.id,
      departureId: typeof departureId === "string" ? departureId : "",
      points,
    });
    return Response.json(result, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof DomainError && error.code in STATUS_BY_CODE) {
      return Response.json(
        { error: error.code, message: error.message },
        { status: STATUS_BY_CODE[error.code], headers: NO_STORE },
      );
    }
    throw error; // cualquier otro fallo es un 500 real
  }
}
