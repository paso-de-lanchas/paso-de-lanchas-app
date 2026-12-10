import type { ServiceRequestKind } from "@/application/schedule/ports";
import type { ServiceOverrideType } from "@/domain/schedule/service-hours";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";

export type ScheduleTxClient = Prisma.TransactionClient | PrismaClient;

export interface ApplyServiceChangeToDocksParams {
  dockIds: readonly string[];
  kind: ServiceRequestKind;
  reason: string;
  extraEndsAt?: Date | null;
  now: Date;
  actorUserId: string;
}

export interface ApplyServiceChangeResult {
  closedCount: number;
  createdOverrideIds: string[];
}

/**
 * Cierra los overrides activos de un tipo en los muelles indicados dentro del cliente/transacción dado.
 */
export async function closeActiveOverridesInTx(
  tx: ScheduleTxClient,
  params: { dockIds: readonly string[]; type: ServiceOverrideType; endedAt: Date },
): Promise<number> {
  if (params.dockIds.length === 0) return 0;
  const res = await tx.dockServiceOverride.updateMany({
    where: {
      dockId: { in: [...params.dockIds] },
      type: params.type,
      startsAt: { lte: params.endedAt },
      OR: [{ endsAt: null }, { endsAt: { gt: params.endedAt } }],
    },
    data: {
      endsAt: params.endedAt,
    },
  });
  return res.count;
}

/**
 * Aplica una suspensión/reanudación o servicio extraordinario (alta/baja) a los muelles indicados
 * dentro de la misma transacción. Reutilizado tanto al aceptar solicitudes entre muelles como en
 * las acciones globales del superadministrador.
 */
export async function applyServiceChangeToDocksInTx(
  tx: ScheduleTxClient,
  params: ApplyServiceChangeToDocksParams,
): Promise<ApplyServiceChangeResult> {
  const { dockIds, kind, reason, extraEndsAt = null, now, actorUserId } = params;
  const type: ServiceOverrideType =
    kind === "SUSPEND" || kind === "RESUME" ? "SUSPENSION" : "EXTRA_SERVICE";
  const enable = kind === "SUSPEND" || kind === "EXTRA_ON";

  const closedCount = await closeActiveOverridesInTx(tx, {
    dockIds,
    type,
    endedAt: now,
  });

  if (!enable) {
    return { closedCount, createdOverrideIds: [] };
  }

  const createdOverrideIds: string[] = [];
  for (const dockId of dockIds) {
    const created = await tx.dockServiceOverride.create({
      data: {
        dockId,
        type,
        reason,
        startsAt: now,
        endsAt: kind === "EXTRA_ON" ? extraEndsAt : null,
        createdById: actorUserId,
      },
      select: { id: true },
    });
    createdOverrideIds.push(created.id);
  }

  return { closedCount, createdOverrideIds };
}
