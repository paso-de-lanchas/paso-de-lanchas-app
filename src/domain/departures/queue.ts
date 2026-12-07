import { DomainError } from "@/domain/shared/domain-error";
import type { VesselKind } from "@/domain/fleet/vessel";

export interface QueueCandidate {
  id: string;
  queuePosition: number | null;
  vesselKind?: VesselKind;
  /** Solo las salidas con llegada confirmada por el admin pueden pasar a abordar. */
  arrivalConfirmedAt?: Date | null;
}

export interface ReorderedQueueItem {
  id: string;
  queuePosition: number;
}

/**
 * Filtra candidatos de la fila pertenecientes a un tipo de embarcación (`BOAT` o `FERRY`).
 */
export function filterQueueByKind<T extends QueueCandidate>(
  items: readonly T[],
  vesselKind: VesselKind,
): T[] {
  return items.filter((item) => item.vesselKind === vesselKind);
}

/**
 * Normaliza y reordena las posiciones consecutivas de la fila (1, 2, 3...) para un mismo muelle y tipo.
 * Si se indica `orderedIds`, respeta ese orden (validando que no falten ni sobren).
 */
export function reorderQueue(
  items: readonly QueueCandidate[],
  orderedIds?: readonly string[],
): ReorderedQueueItem[] {
  if (items.length === 0) {
    if (orderedIds && orderedIds.length > 0) {
      throw new DomainError("INVALID_QUEUE_ORDER", "No hay elementos en la fila para reordenar.");
    }
    return [];
  }

  if (orderedIds) {
    if (orderedIds.length !== items.length) {
      throw new DomainError(
        "INVALID_QUEUE_ORDER",
        "El nuevo orden debe incluir exactamente todas las salidas en fila.",
      );
    }

    const itemMap = new Map(items.map((item) => [item.id, item]));
    const seen = new Set<string>();

    for (const id of orderedIds) {
      if (!itemMap.has(id) || seen.has(id)) {
        throw new DomainError(
          "INVALID_QUEUE_ORDER",
          "El nuevo orden contiene identificadores inválidos o duplicados.",
        );
      }
      seen.add(id);
    }

    return orderedIds.map((id, index) => ({
      id,
      queuePosition: index + 1,
    }));
  }

  const sorted = [...items].sort((a, b) => {
    const posA = a.queuePosition ?? Number.MAX_SAFE_INTEGER;
    const posB = b.queuePosition ?? Number.MAX_SAFE_INTEGER;
    if (posA !== posB) return posA - posB;
    return a.id.localeCompare(b.id);
  });

  return sorted.map((item, index) => ({
    id: item.id,
    queuePosition: index + 1,
  }));
}

/**
 * Elige la siguiente salida en fila (menor `queuePosition`) que ya tenga llegada confirmada.
 * Si se pasa `vesselKind`, considera únicamente ese tipo de embarcación.
 */
export function pickNextInQueue<T extends QueueCandidate>(
  items: readonly T[],
  vesselKind?: VesselKind,
): T | null {
  const queued = items
    .filter((item) => {
      if (item.queuePosition === null) return false;
      if (item.arrivalConfirmedAt == null) return false;
      if (vesselKind !== undefined && item.vesselKind !== vesselKind) return false;
      return true;
    })
    .sort((a, b) => (a.queuePosition ?? 0) - (b.queuePosition ?? 0));

  return queued[0] ?? null;
}
