import { z } from "zod";

import { prisma } from "@/infrastructure/db/prisma";

const DEFAULT_MAX_TRIP_MINUTES = 60;

/** Lee `max_trip_minutes` de system_settings; si falta o es inválido, usa 60. */
export async function getMaxTripMinutes(): Promise<number> {
  const row = await prisma.systemSetting.findUnique({ where: { key: "max_trip_minutes" } });
  const parsed = z.number().int().min(5).max(720).safeParse(row?.value);
  return parsed.success ? parsed.data : DEFAULT_MAX_TRIP_MINUTES;
}
