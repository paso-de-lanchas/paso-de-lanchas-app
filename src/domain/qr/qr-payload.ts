const PREFIX = "PL1";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAYLOAD_RE = /^PL1\.([A-Za-z0-9_-]+)\.(\d{6})(?:\.V([0-9a-fA-F]{32}))?$/;

export type QrPayload = {
  credentialId: string;
  code: string;
  /** UUID del vehículo elegido por el pasajero (opcional; no va firmado por el TOTP). */
  vehicleId?: string;
};

function compactUuid(uuid: string): string {
  if (!UUID_RE.test(uuid)) {
    throw new Error("El identificador del vehículo debe ser un UUID válido.");
  }
  return uuid.replaceAll("-", "").toLowerCase();
}

function expandUuid(compact: string): string {
  const hex = compact.toLowerCase();
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function buildQrPayload({ credentialId, code, vehicleId }: QrPayload): string {
  const base = `${PREFIX}.${credentialId}.${code}`;
  if (!vehicleId) return base;
  return `${base}.V${compactUuid(vehicleId)}`;
}

/** Devuelve null si el texto no tiene el formato esperado (nunca lanza). */
export function parseQrPayload(raw: string): QrPayload | null {
  const match = PAYLOAD_RE.exec(raw.trim());
  if (!match) return null;
  const payload: QrPayload = { credentialId: match[1], code: match[2] };
  if (match[3]) {
    payload.vehicleId = expandUuid(match[3]);
  }
  return payload;
}

export function timeStepAt(nowMs: number, stepSeconds: number): number {
  return Math.floor(nowMs / 1000 / stepSeconds);
}
