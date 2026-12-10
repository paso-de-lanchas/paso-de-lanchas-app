import { Laptop, ShieldAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { ScrollTable } from "@/components/ui/scroll-table";
import {
  SkeletonCard,
  SkeletonHeader,
  SkeletonRegion,
  SkeletonTable,
} from "@/components/ui/skeleton";
import { areaLabel } from "@/domain/auth/staff-area";
import { requireRole } from "@/lib/auth/require-role";
import { listDevicesOverview } from "@/lib/superadmin/devices";

import { formatDateTime, formatRecentDateTime } from "../labels";
import { ApproveDeviceForm, ApprovedDeviceForms } from "./device-forms";

export const metadata: Metadata = { title: "Computadoras autorizadas | Superadministrador" };

const REQUESTER_ROLE: Record<string, string> = {
  ADMIN: "Administrador",
  SUPERADMIN: "Superadministrador",
};

const selectClass =
  "border-line-strong text-ink focus:border-super h-10 rounded-[10px] border bg-white px-3 text-sm outline-none";

/** Solicitudes pendientes y computadoras registradas (RF-120, RF-121). */
export default function DevicesPage({ searchParams }: PageProps<"/superadmin/computadoras">) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-[1360px] px-4 py-6 sm:px-6">
          <SkeletonRegion label="Cargando computadoras autorizadas…" className="space-y-6">
            <SkeletonHeader showBack={false} />
            <SkeletonCard lines={2} hasAction />
            <SkeletonTable rows={4} cols={5} showFilters />
          </SkeletonRegion>
        </main>
      }
    >
      <Devices searchParams={searchParams} />
    </Suspense>
  );
}

async function Devices({
  searchParams,
}: Pick<PageProps<"/superadmin/computadoras">, "searchParams">) {
  await requireRole("SUPERADMIN");
  const params = await searchParams;
  const rawEstado = Array.isArray(params.estado) ? params.estado[0] : params.estado;
  const rawMuelle = Array.isArray(params.muelle) ? params.muelle[0] : params.muelle;
  const rawArea = Array.isArray(params.area) ? params.area[0] : params.area;

  const statusFilter = rawEstado === "APPROVED" || rawEstado === "REVOKED" ? rawEstado : "ALL";
  const dockFilter = typeof rawMuelle === "string" && rawMuelle.trim() ? rawMuelle.trim() : "";
  const areaFilter =
    rawArea === "GENERAL" || rawArea === "BOAT" || rawArea === "FERRY" ? rawArea : "ALL";

  const { pending, approved, revoked, docks } = await listDevicesOverview();
  const now = new Date();

  const allRegistered = [...approved, ...revoked].sort(
    (a, b) =>
      (b.approvedAt?.getTime() ?? b.requestedAt.getTime()) -
      (a.approvedAt?.getTime() ?? a.requestedAt.getTime()),
  );

  const filteredRegistered = allRegistered.filter((device) => {
    if (statusFilter !== "ALL" && device.status !== statusFilter) return false;
    if (dockFilter === "OFFICE" && device.dockId !== null) return false;
    if (dockFilter && dockFilter !== "OFFICE" && device.dockId !== dockFilter) return false;
    if (areaFilter === "GENERAL" && device.vesselScope !== null) return false;
    if (areaFilter === "BOAT" && device.vesselScope !== "BOAT") return false;
    if (areaFilter === "FERRY" && device.vesselScope !== "FERRY") return false;
    return true;
  });

  const hasFilters = statusFilter !== "ALL" || dockFilter !== "" || areaFilter !== "ALL";

  return (
    <main className="mx-auto flex w-full max-w-[1360px] flex-col gap-5 px-4 py-6 sm:px-6">
      <div className="flex flex-col gap-1">
        <h1 className="font-heading text-ink text-[28px] font-bold tracking-tight">
          Computadoras autorizadas
        </h1>
        <p className="text-ink-muted max-w-[75ch] text-[15px]">
          Administradores y superadministradores solo pueden entrar desde estas computadoras. Cuando
          alguien intenta entrar desde otra, llega una solicitud aquí.
        </p>
      </div>

      {/* Solicitudes pendientes (ámbar) */}
      <section
        aria-label="Solicitudes pendientes"
        className="border-line flex flex-col gap-3.5 rounded-[18px] border bg-white p-5 shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-heading text-ink flex items-center gap-2 text-[22px] font-bold">
            <ShieldAlert className="text-warning-ink size-5" aria-hidden="true" />
            Solicitudes pendientes
          </h2>
          <span className="bg-warning-bg text-warning-ink rounded-full px-3 py-0.5 text-xs font-bold tabular-nums">
            {pending.length} {pending.length === 1 ? "pendiente" : "pendientes"}
          </span>
        </div>

        {pending.length === 0 ? (
          <p role="status" className="text-ink-muted text-[15px]">
            No hay solicitudes pendientes en este momento.
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {pending.map((device) => {
              const roleText = REQUESTER_ROLE[device.requestedBy.role] ?? device.requestedBy.role;
              return (
                <li key={device.id}>
                  <article
                    aria-label={device.name}
                    className="bg-warning-bg flex flex-wrap items-center justify-between gap-4 rounded-[14px] border border-[#9a5b00]/25 p-4"
                  >
                    <div className="flex flex-col gap-1">
                      <p className="text-warning-ink text-[17px] font-bold">
                        Nueva computadora · solicitada por {device.requestedBy.fullName} ({roleText}
                        )
                      </p>
                      <p className="text-warning-ink text-sm">
                        {formatRecentDateTime(device.requestedAt, now)} ·{" "}
                        {device.clientInfo ?? "Navegador web"} · {device.requestedBy.email}
                      </p>
                    </div>
                    <ApproveDeviceForm
                      deviceId={device.id}
                      name={device.name}
                      dockId={device.dockId ?? device.requestedBy.dockId}
                      vesselScope={device.vesselScope ?? device.requestedBy.vesselScope}
                      allowOffice={device.requestedBy.role === "SUPERADMIN"}
                      // La computadora de un admin solo se puede aprobar para SU muelle (#42).
                      docks={
                        device.requestedBy.role === "ADMIN"
                          ? docks.filter((dock) => dock.id === device.requestedBy.dockId)
                          : docks
                      }
                    />
                  </article>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Computadoras registradas */}
      <section
        aria-label="Computadoras registradas"
        className="border-line flex flex-col gap-4 rounded-[18px] border bg-white p-5 shadow-xs"
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-heading text-ink flex items-center gap-2 text-[22px] font-bold">
              <Laptop className="text-super size-5" aria-hidden="true" />
              Computadoras registradas ({filteredRegistered.length})
            </h2>
          </div>

          <form method="GET" className="flex flex-wrap items-end gap-2.5">
            <div className="flex flex-col gap-1">
              <label htmlFor="filter-muelle" className="text-ink-muted text-xs font-bold">
                Muelle
              </label>
              <select
                id="filter-muelle"
                name="muelle"
                defaultValue={dockFilter}
                className={selectClass}
              >
                <option value="">Todos los muelles</option>
                <option value="OFFICE">Oficina (sin muelle)</option>
                {docks.map((dock) => (
                  <option key={dock.id} value={dock.id}>
                    {dock.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="filter-area" className="text-ink-muted text-xs font-bold">
                Área
              </label>
              <select
                id="filter-area"
                name="area"
                defaultValue={areaFilter}
                className={selectClass}
              >
                <option value="ALL">Todas las áreas</option>
                <option value="GENERAL">General</option>
                <option value="BOAT">Lanchas</option>
                <option value="FERRY">Transbordador</option>
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="filter-estado" className="text-ink-muted text-xs font-bold">
                Estado
              </label>
              <select
                id="filter-estado"
                name="estado"
                defaultValue={statusFilter}
                className={selectClass}
              >
                <option value="ALL">Autorizadas y revocadas</option>
                <option value="APPROVED">Autorizadas</option>
                <option value="REVOKED">Revocadas</option>
              </select>
            </div>

            <button
              type="submit"
              className="pressable bg-super hover:bg-super-hover h-10 cursor-pointer rounded-[10px] px-4 text-sm font-bold text-white"
            >
              Filtrar
            </button>

            {hasFilters && (
              <Link
                href="/superadmin/computadoras"
                className="text-super inline-flex h-10 items-center px-2 text-sm font-bold underline underline-offset-4"
              >
                Quitar filtros
              </Link>
            )}
          </form>
        </div>

        {filteredRegistered.length === 0 ? (
          <p className="text-ink-muted py-6 text-center text-sm">
            No hay computadoras registradas con esos filtros.
          </p>
        ) : (
          <ScrollTable label="Computadoras registradas">
            <div className="min-w-[760px]">
              {/* Encabezado de columnas */}
              <div
                aria-hidden="true"
                className="border-line text-ink-muted sticky top-0 z-10 grid grid-cols-[minmax(160px,1.4fr)_minmax(130px,1fr)_minmax(180px,1.3fr)_minmax(130px,1fr)_110px_minmax(210px,1.4fr)] gap-3 border-b-2 bg-white px-2 py-2 text-[13px] font-bold"
              >
                <span>Nombre</span>
                <span>Muelle</span>
                <span>Aprobada</span>
                <span>Último uso</span>
                <span>Estado</span>
                <span className="text-right">Acciones</span>
              </div>

              <ul className="divide-line divide-y">
                {filteredRegistered.map((device) => {
                  const isApproved = device.status === "APPROVED";
                  return (
                    <li key={device.id}>
                      <article
                        aria-label={device.name}
                        className="hover:bg-surface/40 grid grid-cols-[minmax(160px,1.4fr)_minmax(130px,1fr)_minmax(180px,1.3fr)_minmax(130px,1fr)_110px_minmax(210px,1.4fr)] items-center gap-3 px-2 py-3 text-[15px]"
                      >
                        <div className="min-w-0">
                          <p className="text-ink truncate font-bold">{device.name}</p>
                          <p className="text-ink-muted truncate text-xs">
                            {device.requestedBy.fullName}
                            {device.clientInfo ? ` · ${device.clientInfo}` : ""}
                          </p>
                        </div>

                        <div className="min-w-0">
                          <p className="text-ink text-sm">
                            {device.dockName ?? "Oficina (sin muelle)"}
                          </p>
                          <p className="text-ink-muted text-xs font-semibold">
                            Área: {areaLabel(device.vesselScope)}
                          </p>
                        </div>

                        <p className="text-ink-muted text-sm tabular-nums">
                          {device.approvedAt
                            ? `${formatDateTime(device.approvedAt)}${device.approvedByName ? ` · ${device.approvedByName}` : ""}`
                            : "—"}
                        </p>

                        <p className="text-ink-muted text-sm tabular-nums">
                          {device.lastSeenAt
                            ? formatRecentDateTime(device.lastSeenAt, now)
                            : "Nunca"}
                        </p>

                        <div>
                          <span
                            className={`inline-flex rounded-full px-2.5 py-1 text-[13px] font-bold whitespace-nowrap ${
                              isApproved
                                ? "bg-success-bg text-success-ink"
                                : "bg-danger-bg text-danger-ink"
                            }`}
                          >
                            {isApproved ? "Autorizada" : "Revocada"}
                          </span>
                        </div>

                        <div className="text-right">
                          {isApproved ? (
                            <ApprovedDeviceForms
                              deviceId={device.id}
                              name={device.name}
                              vesselScope={device.vesselScope}
                              hasDock={device.dockId !== null}
                            />
                          ) : (
                            <span className="text-ink-muted text-xs">Sin acceso</span>
                          )}
                        </div>
                      </article>
                    </li>
                  );
                })}
              </ul>
            </div>
          </ScrollTable>
        )}

        <p className="text-ink-muted text-[13px]">
          Revocar una computadora cierra de inmediato las sesiones abiertas en ella. Queda
          registrado en la bitácora.
        </p>
      </section>
    </main>
  );
}
