/**
 * Enmascara un número telefónico para mostrarlo en taquilla o listas sin exponer el dato completo
 * (LFPDPPP). Ejemplo: "2291234521" → "229 •••• 4521".
 */
export function maskPhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 7) return "••••";
  const prefix = digits.slice(0, 3);
  const suffix = digits.slice(-4);
  return `${prefix} •••• ${suffix}`;
}

/** Iniciales de un nombre completo para avatares de taquilla (máx. 2 letras). */
export function initialsOf(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/** Escapa una celda de CSV previniendo inyección de fórmulas y comillas. */
export function csvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}
