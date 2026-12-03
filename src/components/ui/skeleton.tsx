import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/** Bloque base de skeleton con brillo animado solo con transform (sin brillo con reduce-motion). */
export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn("skeleton-shimmer bg-line/70 relative overflow-hidden rounded-lg", className)}
    />
  );
}

/** Contenedor accesible de carga: anuncia el estado una sola vez sin texto visible. */
export function SkeletonRegion({
  label = "Cargando…",
  className,
  children,
}: {
  label?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div role="status" aria-live="polite" aria-busy="true" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

/** Encabezado típico de pantalla: enlace de regreso, título y subtítulo opcional. */
export function SkeletonHeader({
  showBack = true,
  hasSubtitle = true,
  className,
}: {
  showBack?: boolean;
  hasSubtitle?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("space-y-2", className)}>
      {showBack && <Skeleton className="h-3.5 w-28" />}
      <Skeleton className="h-7 w-52 max-w-[75%]" />
      {hasSubtitle && <Skeleton className="h-4 w-72 max-w-[90%]" />}
    </div>
  );
}

/** Tarjeta genérica de contenido (avisos, viajes, embarcaciones, computadoras, accesos). */
export function SkeletonCard({
  lines = 2,
  hasAction = false,
  className,
}: {
  lines?: number;
  hasAction?: boolean;
  className?: string;
}) {
  const widths = ["w-full", "w-4/5", "w-3/5"];
  return (
    <div
      className={cn("border-line space-y-3 rounded-2xl border bg-white p-4 shadow-xs", className)}
    >
      <div className="flex items-center justify-between gap-3">
        <Skeleton className="h-5 w-44 max-w-[65%]" />
        <Skeleton className="h-5 w-16 rounded-full" />
      </div>
      <div className="space-y-2">
        {Array.from({ length: lines }, (_, index) => (
          <Skeleton key={index} className={cn("h-3.5", widths[index % widths.length])} />
        ))}
      </div>
      {hasAction && <Skeleton className="mt-2 h-11 w-full rounded-xl" />}
    </div>
  );
}

/** Lista vertical de tarjetas skeleton. */
export function SkeletonList({
  count = 3,
  lines = 2,
  hasAction = false,
  className,
}: {
  count?: number;
  lines?: number;
  hasAction?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("space-y-3", className)}>
      {Array.from({ length: count }, (_, index) => (
        <SkeletonCard key={index} lines={lines} hasAction={hasAction} />
      ))}
    </div>
  );
}

/** Tarjeta de formulario con campos etiquetados y botón principal. */
export function SkeletonForm({
  fields = 3,
  hasButton = true,
  className,
}: {
  fields?: number;
  hasButton?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn("border-line space-y-4 rounded-2xl border bg-white p-5 shadow-xs", className)}
    >
      {Array.from({ length: fields }, (_, index) => (
        <div key={index} className="space-y-2">
          <Skeleton className="h-3.5 w-32" />
          <Skeleton className="h-11 w-full rounded-xl" />
        </div>
      ))}
      {hasButton && <Skeleton className="h-12 w-full rounded-xl" />}
    </div>
  );
}

/** Tabla con barra de filtros opcional y filas skeleton. */
export function SkeletonTable({
  rows = 5,
  cols = 4,
  showFilters = false,
  className,
}: {
  rows?: number;
  cols?: number;
  showFilters?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("space-y-4", className)}>
      {showFilters && (
        <div className="border-line flex flex-wrap items-end gap-3 rounded-2xl border bg-white p-4 shadow-xs">
          <Skeleton className="h-10 w-44 flex-1 rounded-xl" />
          <Skeleton className="h-10 w-36 rounded-xl" />
          <Skeleton className="h-10 w-24 rounded-xl" />
        </div>
      )}
      <div className="border-line overflow-hidden rounded-2xl border bg-white shadow-xs">
        <div className="border-line bg-surface/70 flex gap-4 border-b px-4 py-3">
          {Array.from({ length: cols }, (_, index) => (
            <Skeleton key={index} className="h-3.5 flex-1" />
          ))}
        </div>
        <div className="divide-line divide-y">
          {Array.from({ length: rows }, (_, rowIndex) => (
            <div key={rowIndex} className="flex items-center gap-4 px-4 py-3.5">
              {Array.from({ length: cols }, (_, colIndex) => (
                <Skeleton key={colIndex} className="h-4 flex-1" />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Skeleton del mapa en vivo: rectángulo grande del mapa + lista de embarcaciones en camino. */
export function SkeletonMap({ label = "Cargando mapa…" }: { label?: string }) {
  return (
    <SkeletonRegion label={label} className="flex flex-col gap-4">
      <Skeleton className="h-[55vh] min-h-72 w-full rounded-2xl" />
      <Skeleton className="h-6 w-36" />
      <SkeletonList count={2} lines={2} />
    </SkeletonRegion>
  );
}

/** Skeleton de la pantalla de QR: encabezado opcional + selector + tarjeta QR + aviso. */
export function SkeletonQr({
  hideHeading = false,
  label = "Preparando tu QR…",
}: {
  hideHeading?: boolean;
  label?: string;
}) {
  return (
    <SkeletonRegion label={label} className="flex w-full flex-col gap-3.5">
      {!hideHeading && (
        <div className="flex items-center gap-2.5">
          <Skeleton className="size-11 shrink-0 rounded-full" />
          <Skeleton className="h-7 w-48 max-w-[75%]" />
        </div>
      )}
      <Skeleton className="h-[52px] w-full rounded-[14px]" />
      <div className="border-line flex w-full flex-col items-center gap-3.5 rounded-[22px] border bg-white p-5 shadow-xs">
        <Skeleton className="aspect-square w-full max-w-[264px] rounded-xl" />
        <div className="w-full space-y-2">
          <div className="flex justify-between gap-2">
            <Skeleton className="h-3.5 w-36" />
            <Skeleton className="h-3.5 w-24" />
          </div>
          <Skeleton className="h-2 w-full rounded-full" />
        </div>
        <div className="flex flex-col items-center gap-1.5">
          <Skeleton className="h-4 w-44" />
          <Skeleton className="h-3.5 w-36" />
        </div>
      </div>
      <Skeleton className="h-14 w-full rounded-[14px]" />
    </SkeletonRegion>
  );
}
