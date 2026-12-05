import { z } from "zod";

import {
  ANNOUNCEMENT_ICONS,
  DEFAULT_ANNOUNCEMENT_ICON,
  parseMexicoDateTimeInput,
} from "@/domain/announcements/announcement";
import { longTextSchema, shortTextSchema, uuidSchema } from "@/domain/shared/validators";

export const publishAnnouncementSchema = z.object({
  title: shortTextSchema({
    min: 3,
    max: 120,
    requiredMessage: "El título debe tener al menos 3 caracteres.",
    tooLongMessage: "El título no puede exceder 120 caracteres.",
  }),
  message: longTextSchema({
    min: 5,
    max: 1000,
    requiredMessage: "El mensaje debe tener al menos 5 caracteres.",
    tooLongMessage: "El mensaje no puede exceder 1,000 caracteres.",
  }),
  icon: z.preprocess(
    (value) =>
      value === undefined || value === null || value === "" ? DEFAULT_ANNOUNCEMENT_ICON : value,
    z.enum(ANNOUNCEMENT_ICONS, {
      error: "El ícono seleccionado no es válido.",
    }),
  ),
  dockId: z
    .string()
    .trim()
    .optional()
    .transform((value) => (!value || value === "ALL" ? null : value))
    .pipe(uuidSchema("El muelle seleccionado no es válido.").nullable()),
  startsAtRaw: z.string().trim().optional().default(""),
  endsAtRaw: z.string().trim().optional().default(""),
});

export const closeAnnouncementSchema = z.object({
  announcementId: z
    .string({ error: "El identificador del aviso es obligatorio." })
    .trim()
    .pipe(uuidSchema("El identificador del aviso no es válido.")),
});

export function parseAnnouncementSchedule(
  startsAtRaw: string,
  endsAtRaw: string,
  now: Date,
): { ok: true; startsAt: Date; endsAt: Date | null } | { ok: false; message: string } {
  let startsAt = now;
  if (startsAtRaw.length > 0) {
    const parsedStart = parseMexicoDateTimeInput(startsAtRaw);
    if (!parsedStart) {
      return { ok: false, message: "La fecha y hora de inicio no son válidas." };
    }
    startsAt = parsedStart;
  }

  let endsAt: Date | null = null;
  if (endsAtRaw.length > 0) {
    const parsedEnd = parseMexicoDateTimeInput(endsAtRaw);
    if (!parsedEnd) {
      return { ok: false, message: "La fecha y hora de fin no son válidas." };
    }
    endsAt = parsedEnd;
  }

  if (endsAt !== null && endsAt.getTime() <= startsAt.getTime()) {
    return {
      ok: false,
      message: "La fecha de fin de vigencia debe ser posterior al inicio.",
    };
  }

  return { ok: true, startsAt, endsAt };
}
