import { delMany, get, keys, set } from "idb-keyval";

export interface BalanceSnapshot {
  balanceCents: number;
  belowGeneralFare: boolean;
  currentGeneralFareCents: number | null;
}

export interface WalletMovementSnapshot {
  id: string;
  typeLabel: string;
  createdAtIso: string;
  reason: string | null;
  dockName: string | null;
  amountCents: number;
}

export interface TripSnapshot {
  id: string;
  route: string;
  statusLabel: string;
  vesselLabel: string;
  seatNumber: number;
  vehiclePlate: string | null;
  createdAtIso: string;
  formattedAmount: string;
}

export interface SnapshotData {
  balance: BalanceSnapshot;
  "wallet-history": { items: WalletMovementSnapshot[] };
  trips: { items: TripSnapshot[]; totalItems: number };
}

export type SnapshotKind = keyof SnapshotData;

export interface Snapshot<T> {
  data: T;
  savedAt: number;
}

const LAST_USER_KEY = "offline:lastUser";

export const snapshotKey = (userId: string, kind: SnapshotKind) => `snap:${userId}:${kind}`;

/** Claves que este módulo guarda en el celular: credenciales del QR, fotos y último usuario. */
export function isOfflineKey(key: IDBValidKey): boolean {
  return (
    typeof key === "string" &&
    (key.startsWith("qr:") || key.startsWith("snap:") || key === LAST_USER_KEY)
  );
}

export async function saveSnapshot<K extends SnapshotKind>(
  userId: string,
  kind: K,
  data: SnapshotData[K],
): Promise<void> {
  try {
    await set(snapshotKey(userId, kind), { data, savedAt: Date.now() });
    await set(LAST_USER_KEY, userId);
  } catch {
    // Sin IndexedDB no hay modo sin conexión, pero la página no debe fallar.
  }
}

export async function loadSnapshot<K extends SnapshotKind>(
  userId: string,
  kind: K,
): Promise<Snapshot<SnapshotData[K]> | null> {
  try {
    return (await get<Snapshot<SnapshotData[K]>>(snapshotKey(userId, kind))) ?? null;
  } catch {
    return null;
  }
}

export async function loadLastUserId(): Promise<string | null> {
  try {
    return (await get<string>(LAST_USER_KEY)) ?? null;
  } catch {
    return null;
  }
}

const DISMISSED_FINISHED_PREFIX = "pl:dismissed-finished:";

export function getDismissedFinishedBoardingId(userId: string): string | null {
  try {
    return window.localStorage.getItem(`${DISMISSED_FINISHED_PREFIX}${userId}`);
  } catch {
    return null;
  }
}

export function dismissFinishedBoardingId(userId: string, boardingId: string): void {
  try {
    window.localStorage.setItem(`${DISMISSED_FINISHED_PREFIX}${userId}`, boardingId);
  } catch {
    // Almacenamiento local deshabilitado o lleno: no debe romper la pantalla.
  }
}

/** Borra del celular todo lo guardado para uso sin conexión. Nunca lanza errores. */
export async function clearOfflineData(): Promise<void> {
  try {
    await delMany((await keys()).filter(isOfflineKey));
  } catch {
    // Cerrar sesión no debe quedar bloqueado por un fallo de IndexedDB.
  }
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key?.startsWith(DISMISSED_FINISHED_PREFIX)) {
        toRemove.push(key);
      }
    }
    for (const key of toRemove) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Sin localStorage disponible.
  }
}
