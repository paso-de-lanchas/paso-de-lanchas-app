import { del, delMany, get, keys, set } from "idb-keyval";

export type TravelMode = "BOAT" | "FERRY";
export type PassengerCategory = "GENERAL" | "STUDENT" | "INAPAM";

export interface StoredQrCredential {
  credentialId: string;
  secret: string;
  stepSeconds: number;
}

export interface StoredQrPrefs {
  mode: TravelMode;
  vehicleId: string | null;
}

export interface StoredQrVehicle {
  id: string;
  vehicleTypeId: number;
  vehicleTypeName: string;
  brand: string;
  model: string;
  color: string;
  plate: string | null;
  fareCents: number | null;
  formattedFare: string | null;
}

export interface StoredQrMeta {
  fullName: string;
  category: PassengerCategory;
  boatFareCents: number | null;
  ferryPedestrianFareCents?: number | null;
  vehicles: StoredQrVehicle[];
}

const credentialKey = (userId: string) => `qr:${userId}`;
const prefsKey = (userId: string) => `qr:prefs:${userId}`;
const metaKey = (userId: string) => `qr:meta:${userId}`;

export async function getStoredQrCredential(userId: string): Promise<StoredQrCredential | null> {
  try {
    return (await get<StoredQrCredential>(credentialKey(userId))) ?? null;
  } catch {
    return null;
  }
}

export async function setStoredQrCredential(
  userId: string,
  credential: StoredQrCredential,
): Promise<void> {
  await set(credentialKey(userId), credential);
}

export async function deleteStoredQrCredential(userId: string): Promise<void> {
  try {
    await del(credentialKey(userId));
  } catch {
    // Si IndexedDB falla, continuar sin bloquear.
  }
}

/** Normaliza preferencias viejas (`PEDESTRIAN`/`VEHICLE`) a `BOAT`/`FERRY`. */
export function normalizeStoredQrPrefs(raw: unknown): StoredQrPrefs | null {
  if (!raw || typeof raw !== "object") return null;
  const candidate = raw as { mode?: unknown; vehicleId?: unknown };
  const vehicleId = typeof candidate.vehicleId === "string" ? candidate.vehicleId : null;
  if (candidate.mode === "BOAT" || candidate.mode === "PEDESTRIAN") {
    return { mode: "BOAT", vehicleId };
  }
  if (candidate.mode === "FERRY" || candidate.mode === "VEHICLE") {
    return { mode: "FERRY", vehicleId };
  }
  return null;
}

export async function getStoredQrPrefs(userId: string): Promise<StoredQrPrefs | null> {
  try {
    return normalizeStoredQrPrefs(await get<unknown>(prefsKey(userId)));
  } catch {
    return null;
  }
}

export async function setStoredQrPrefs(userId: string, prefs: StoredQrPrefs): Promise<void> {
  try {
    await set(prefsKey(userId), prefs);
  } catch {
    // Preferencia no crítica.
  }
}

export async function getStoredQrMeta(userId: string): Promise<StoredQrMeta | null> {
  try {
    return (await get<StoredQrMeta>(metaKey(userId))) ?? null;
  } catch {
    return null;
  }
}

export async function setStoredQrMeta(userId: string, meta: StoredQrMeta): Promise<void> {
  try {
    await set(metaKey(userId), meta);
  } catch {
    // Caché offline no crítica.
  }
}

/** Borra del celular todas las credenciales y cachés QR guardadas (`qr:*`). Nunca lanza errores. */
export async function clearStoredQrCredentials(): Promise<void> {
  try {
    const stored = await keys();
    const qrKeys = stored.filter((k) => typeof k === "string" && k.startsWith("qr:"));
    await delMany(qrKeys);
  } catch {
    // Si IndexedDB falla, cerrar sesión no debe quedar bloqueado.
  }
}
