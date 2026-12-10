import { z } from "zod";

import { DomainError } from "@/domain/shared/domain-error";

import type { ScheduleActorRole, ScheduleRepository, WeeklyServiceHourInput } from "./ports";

const HH_MM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

const daySchema = z
  .object({
    weekday: z.number().int().min(0).max(6),
    opensAt: z.string().regex(HH_MM_REGEX, "Usa formato de hora HH:MM (24 h)."),
    closesAt: z.string().regex(HH_MM_REGEX, "Usa formato de hora HH:MM (24 h)."),
  })
  .refine((d) => toMinutes(d.opensAt) < toMinutes(d.closesAt), {
    message: "La hora de cierre debe ser posterior a la hora de apertura.",
  });

const updateServiceHoursSchema = z.object({
  dockId: z.string().uuid("Identificador de muelle inválido."),
  actorUserId: z.string().uuid("Usuario inválido."),
  actorDockId: z.string().uuid().nullable(),
  actorRole: z.enum(["ADMIN", "SUPERADMIN"], {
    message: "Tu rol no tiene permiso para modificar el horario de servicio.",
  }),
  hours: z
    .array(daySchema)
    .length(7, "Debes indicar el horario para los 7 días de la semana.")
    .refine((items) => new Set(items.map((i) => i.weekday)).size === 7, {
      message: "No se pueden repetir días de la semana.",
    }),
});

export interface UpdateServiceHoursInput {
  dockId: string;
  actorUserId: string;
  actorDockId: string | null;
  actorRole: ScheduleActorRole;
  hours: WeeklyServiceHourInput[];
}

export function createUpdateServiceHours(repo: ScheduleRepository) {
  return async function updateServiceHours(input: UpdateServiceHoursInput): Promise<void> {
    const parsed = updateServiceHoursSchema.safeParse(input);
    if (!parsed.success) {
      throw new DomainError(
        "INVALID_SERVICE_HOURS",
        parsed.error.issues[0]?.message ?? "Revisa el horario de servicio.",
      );
    }

    if (parsed.data.actorRole === "ADMIN") {
      if (!parsed.data.actorDockId || parsed.data.actorDockId !== parsed.data.dockId) {
        throw new DomainError(
          "DOCK_ACCESS_DENIED",
          "Solo puedes modificar el horario de servicio de tu muelle asignado.",
        );
      }
    } else {
      if (!repo.dockExists) {
        throw new DomainError(
          "INVALID_DOCK",
          "El repositorio de horarios no permite verificar el muelle.",
        );
      }
      const exists = await repo.dockExists(parsed.data.dockId);
      if (!exists) {
        throw new DomainError("INVALID_DOCK", "El muelle seleccionado no existe.");
      }
    }

    if (!repo.upsertServiceHours) {
      throw new DomainError(
        "SCHEDULE_WRITE_UNSUPPORTED",
        "El repositorio de horarios no soporta actualización.",
      );
    }

    await repo.upsertServiceHours({
      dockId: parsed.data.dockId,
      hours: parsed.data.hours,
      actorUserId: parsed.data.actorUserId,
    });
  };
}
