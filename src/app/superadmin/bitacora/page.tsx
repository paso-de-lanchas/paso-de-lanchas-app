import { Download } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { createListAuditLogs, type AuditLogFilters } from "@/application/audit/list-audit-logs";
import { ScrollTable } from "@/components/ui/scroll-table";
import { SkeletonHeader, SkeletonRegion, SkeletonTable } from "@/components/ui/skeleton";
import {
  AUDIT_CATEGORIES,
  AUDIT_CATEGORY_LABELS,
  auditActionCategory,
  auditActionLabel,
  auditDeviceDisplay,
  type AuditCategory,
  summarizeAuditDetails,
} from "@/domain/audit/audit-log";
import { createPrismaAuditLogReader } from "@/infrastructure/audit/prisma-audit-log-reader";
import { requireRole } from "@/lib/auth/require-role";

import { AUDIT_CATEGORY_STYLE, formatDateTime } from "../labels";

export const metadata: Metadata = { title: "Bitácora de auditoría | Superadministrador" };

const inputClass =
  "border-line-strong text-ink focus:border-super h-10 rounded-[10px] border bg-white px-3 text-sm outline-none";

const FIELD_LABELS: Record<string, string> = {
  categoria: "categoría",
  usuario: "usuario",
  accion: "acción",
  desde: "desde",
  hasta: "hasta",
  pagina: "página",
};

/** Bitácora de auditoría, solo lectura (RF-122 a RF-124). */
export default function AuditLogPage({ searchParams }: PageProps<"/superadmin/bitacora">) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-[1360px] px-4 py-6 sm:px-6">
          <SkeletonRegion label="Cargando bitácora de auditoría…" className="space-y-6">
            <SkeletonHeader showBack={false} />
            <SkeletonTable rows={8} cols={5} showFilters />
          </SkeletonRegion>
        </main>
      }
    >
      <AuditLogList searchParams={searchParams} />
    </Suspense>
  );
}

function buildQueryParams(
  filters: AuditLogFilters,
  overrides: { pagina?: number; categoria?: AuditCategory | null; clearAction?: boolean } = {},
): URLSearchParams {
  const params = new URLSearchParams();
  const cat = overrides.categoria === null ? undefined : (overrides.categoria ?? filters.categoria);
  if (cat) params.set("categoria", cat);
  if (filters.usuario) params.set("usuario", filters.usuario);
  if (!overrides.clearAction && filters.accion) params.set("accion", filters.accion);
  if (filters.desde) params.set("desde", filters.desde);
  if (filters.hasta) params.set("hasta", filters.hasta);
  if (overrides.pagina && overrides.pagina > 1) params.set("pagina", String(overrides.pagina));
  return params;
}

function pageHref(filters: AuditLogFilters, page: number): string {
  const params = buildQueryParams(filters, { pagina: page });
  if (page === 1) params.set("pagina", "1");
  return `/superadmin/bitacora?${params.toString()}`;
}

function categoryHref(filters: AuditLogFilters, category: AuditCategory | null): string {
  const params = buildQueryParams(filters, { categoria: category, clearAction: true });
  const qs = params.toString();
  return qs ? `/superadmin/bitacora?${qs}` : "/superadmin/bitacora";
}

function exportCsvHref(filters: AuditLogFilters): string {
  const params = buildQueryParams(filters);
  const qs = params.toString();
  return qs ? `/api/superadmin/bitacora/export.csv?${qs}` : "/api/superadmin/bitacora/export.csv";
}

async function AuditLogList({
  searchParams,
}: Pick<PageProps<"/superadmin/bitacora">, "searchParams">) {
  await requireRole("SUPERADMIN");
  const result = await createListAuditLogs(createPrismaAuditLogReader())(await searchParams);
  const { filters } = result;
  const activeCategory = filters.categoria ?? null;

  return (
    <main className="mx-auto flex w-full max-w-[1360px] flex-col gap-4 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h1 className="font-heading text-ink text-[28px] font-bold tracking-tight">
            Bitácora de auditoría
          </h1>
          <p className="text-ink-muted text-sm">Los registros no se pueden editar ni borrar.</p>
        </div>
        <a
          href={exportCsvHref(filters)}
          className="border-line-strong text-ink hover:bg-surface inline-flex min-h-10 items-center gap-2 rounded-[10px] border bg-white px-3.5 text-sm font-bold shadow-2xs transition-colors"
        >
          <Download className="text-super size-4" aria-hidden="true" />
          Exportar CSV
        </a>
      </div>

      {/* Barra de categorías y filtros */}
      <div className="border-line flex flex-col gap-4 rounded-2xl border bg-white p-4 shadow-xs">
        <div className="flex flex-col gap-1.5">
          <span className="text-ink text-xs font-bold">Tipo de acción</span>
          <div role="group" aria-label="Tipo de acción" className="flex flex-wrap gap-1.5">
            <Link
              href={categoryHref(filters, null)}
              aria-current={activeCategory === null ? "true" : undefined}
              className={
                activeCategory === null
                  ? "bg-super inline-flex h-9 items-center rounded-full px-3.5 text-sm font-bold text-white"
                  : "border-line-strong text-ink hover:bg-surface inline-flex h-9 items-center rounded-full border bg-white px-3.5 text-sm font-bold"
              }
            >
              Todo
            </Link>
            {AUDIT_CATEGORIES.map((cat) => {
              const selected = activeCategory === cat;
              return (
                <Link
                  key={cat}
                  href={categoryHref(filters, cat)}
                  aria-current={selected ? "true" : undefined}
                  className={
                    selected
                      ? "bg-super inline-flex h-9 items-center rounded-full px-3.5 text-sm font-bold text-white"
                      : "border-line-strong text-ink hover:bg-surface inline-flex h-9 items-center rounded-full border bg-white px-3.5 text-sm font-bold"
                  }
                >
                  {AUDIT_CATEGORY_LABELS[cat]}
                </Link>
              );
            })}
          </div>
        </div>

        <form method="GET" className="flex flex-wrap items-end gap-3">
          {activeCategory && <input type="hidden" name="categoria" value={activeCategory} />}
          <div className="flex min-w-[210px] flex-1 flex-col gap-1">
            <label htmlFor="usuario" className="text-ink-muted text-xs font-bold">
              Usuario (correo)
            </label>
            <input
              id="usuario"
              name="usuario"
              type="search"
              maxLength={120}
              placeholder="Ej. admin.coa@…"
              defaultValue={filters.usuario ?? ""}
              className={inputClass}
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="accion" className="text-ink-muted text-xs font-bold">
              Acción
            </label>
            <select
              id="accion"
              name="accion"
              defaultValue={filters.accion ?? ""}
              className={inputClass}
            >
              <option value="">Todas</option>
              {result.actions.map((action) => (
                <option key={action} value={action}>
                  {auditActionLabel(action)}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="desde" className="text-ink-muted text-xs font-bold">
              Desde
            </label>
            <input
              id="desde"
              name="desde"
              type="date"
              defaultValue={filters.desde ?? ""}
              className={inputClass}
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="hasta" className="text-ink-muted text-xs font-bold">
              Hasta
            </label>
            <input
              id="hasta"
              name="hasta"
              type="date"
              defaultValue={filters.hasta ?? ""}
              className={inputClass}
            />
          </div>

          <button
            type="submit"
            className="pressable bg-super hover:bg-super-hover h-10 cursor-pointer rounded-[10px] px-4 text-sm font-bold text-white"
          >
            Filtrar
          </button>

          <Link
            href="/superadmin/bitacora"
            className="text-super inline-flex h-10 items-center px-2 text-sm font-bold underline underline-offset-4"
          >
            Quitar filtros
          </Link>
        </form>
      </div>

      {result.invalid.length > 0 && (
        <p
          role="alert"
          className="bg-warning-bg text-warning-ink rounded-xl border border-[#9a5b00]/30 p-3 text-sm font-semibold"
        >
          Se ignoró un filtro no válido:{" "}
          {result.invalid.map((f) => FIELD_LABELS[f] ?? f).join(", ")}.
        </p>
      )}

      <p className="text-ink-muted text-sm tabular-nums" aria-live="polite">
        {result.total} registro{result.total === 1 ? "" : "s"} · página {result.page} de{" "}
        {result.totalPages}
      </p>

      <section
        aria-label="Registros"
        className="border-line overflow-hidden rounded-[18px] border bg-white p-4 shadow-xs sm:px-5"
      >
        <ScrollTable label="Registros de bitácora">
          <table className="w-full min-w-[780px] border-collapse text-left text-[15px]">
            <thead>
              <tr className="border-line text-ink-muted border-b-2 text-[13px] font-bold">
                <th className="px-2 py-2.5">Fecha y hora</th>
                <th className="px-2 py-2.5">Usuario</th>
                <th className="px-2 py-2.5">Acción</th>
                <th className="px-2 py-2.5">Detalle</th>
                <th className="px-2 py-2.5">Equipo</th>
              </tr>
            </thead>
            <tbody className="divide-line divide-y">
              {result.rows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="text-ink-muted px-3 py-8 text-center text-sm">
                    No hay registros con esos filtros.
                  </td>
                </tr>
              ) : (
                result.rows.map((row) => {
                  const category = auditActionCategory(row.action);
                  const summary = summarizeAuditDetails(row.action, row.details);
                  const hasDetails =
                    row.details !== null &&
                    row.details !== undefined &&
                    (typeof row.details !== "object" ||
                      Object.keys(row.details as object).length > 0);
                  return (
                    <tr key={row.id} className="hover:bg-surface/40 align-top">
                      <td className="text-ink px-2 py-2.5 text-sm whitespace-nowrap tabular-nums">
                        {formatDateTime(row.createdAt)}
                      </td>
                      <td className="px-2 py-2.5 text-sm">
                        {row.userEmail ? (
                          <>
                            <span className="text-ink block font-semibold">{row.userName}</span>
                            <span className="text-ink-muted block text-xs">{row.userEmail}</span>
                          </>
                        ) : (
                          <span className="text-ink-muted">Sistema / sin cuenta</span>
                        )}
                      </td>
                      <td className="px-2 py-2.5">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-[13px] font-bold whitespace-nowrap ${AUDIT_CATEGORY_STYLE[category]}`}
                        >
                          {auditActionLabel(row.action)}
                        </span>
                      </td>
                      <td className="px-2 py-2.5 text-sm">
                        <p className="text-ink">{summary}</p>
                        {hasDetails && (
                          <details className="mt-1">
                            <summary className="text-super cursor-pointer text-xs font-bold hover:underline">
                              Ver JSON saneado
                            </summary>
                            <pre className="bg-surface text-ink-muted mt-1.5 max-w-md overflow-x-auto rounded-lg p-2 font-mono text-xs whitespace-pre-wrap">
                              {JSON.stringify(row.details, null, 2)}
                            </pre>
                          </details>
                        )}
                      </td>
                      <td className="text-ink-muted px-2 py-2.5 text-sm whitespace-nowrap">
                        {auditDeviceDisplay(row)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </ScrollTable>
      </section>

      {result.totalPages > 1 && (
        <nav aria-label="Páginas" className="flex items-center gap-4 text-sm">
          {result.page > 1 && (
            <Link
              className="text-super font-bold underline underline-offset-4"
              href={pageHref(filters, result.page - 1)}
            >
              ← Anterior
            </Link>
          )}
          {result.page < result.totalPages && (
            <Link
              className="text-super font-bold underline underline-offset-4"
              href={pageHref(filters, result.page + 1)}
            >
              Siguiente →
            </Link>
          )}
        </nav>
      )}
    </main>
  );
}
