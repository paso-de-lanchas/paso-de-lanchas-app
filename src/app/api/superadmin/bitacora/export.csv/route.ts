import { buildAuditLogQuery, parseAuditLogFilters } from "@/application/audit/list-audit-logs";
import {
  AUDIT_CATEGORY_LABELS,
  auditActionCategory,
  auditActionLabel,
  auditDeviceDisplay,
  redactAuditDetails,
  summarizeAuditDetails,
} from "@/domain/audit/audit-log";
import { csvCell } from "@/domain/shared/mask-contact";
import { createPrismaAuditLogReader } from "@/infrastructure/audit/prisma-audit-log-reader";
import { requireApiRole } from "@/lib/auth/require-role";

const MAX_EXPORT_ROWS = 5_000;

const dateTimeFormat = new Intl.DateTimeFormat("es-MX", {
  dateStyle: "short",
  timeStyle: "medium",
  timeZone: "America/Mexico_City",
});

/** Exportación CSV de la bitácora filtrada (solo SUPERADMIN, solo lectura). */
export async function GET(request: Request): Promise<Response> {
  const auth = await requireApiRole("SUPERADMIN");
  if (!auth.ok) return auth.response;

  const url = new URL(request.url);
  const raw: Record<string, unknown> = {
    categoria: url.searchParams.get("categoria") ?? undefined,
    usuario: url.searchParams.get("usuario") ?? undefined,
    accion: url.searchParams.get("accion") ?? undefined,
    desde: url.searchParams.get("desde") ?? undefined,
    hasta: url.searchParams.get("hasta") ?? undefined,
  };

  const { filters, invalid } = parseAuditLogFilters(raw);
  const query = buildAuditLogQuery(filters, invalid, 0, MAX_EXPORT_ROWS);
  const reader = createPrismaAuditLogReader();
  const { rows } = await reader.list(query);

  const header = [
    "Fecha y hora (México)",
    "Usuario",
    "Correo",
    "Categoría",
    "Acción",
    "Código",
    "Resumen",
    "Entidad",
    "Equipo",
  ]
    .map(csvCell)
    .join(",");

  const dataLines = rows.map((row) => {
    const safeDetails = redactAuditDetails(row.details);
    const category = auditActionCategory(row.action);
    return [
      dateTimeFormat.format(row.createdAt),
      row.userName ?? "Sistema / sin cuenta",
      row.userEmail ?? "",
      AUDIT_CATEGORY_LABELS[category],
      auditActionLabel(row.action),
      row.action,
      summarizeAuditDetails(row.action, safeDetails),
      row.entityId ? `${row.entity}:${row.entityId}` : row.entity,
      auditDeviceDisplay(row),
    ]
      .map(csvCell)
      .join(",");
  });

  const csvBody = `\uFEFF${[header, ...dataLines].join("\r\n")}\r\n`;
  const stamp = new Date().toISOString().slice(0, 10);

  return new Response(csvBody, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="bitacora-auditoria-${stamp}.csv"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
