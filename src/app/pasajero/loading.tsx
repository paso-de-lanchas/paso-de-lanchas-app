import { Skeleton, SkeletonCard, SkeletonRegion } from "@/components/ui/skeleton";

const SHORTCUT_PLACEHOLDERS = [0, 1, 2] as const;

/** Skeleton del tablero principal del pasajero con el orden real de /pasajero. */
export default function PassengerLoading() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-4 pt-[max(env(safe-area-inset-top),1.25rem)] pb-6">
      <SkeletonRegion label="Cargando inicio del pasajero…" className="flex flex-col gap-5">
        {/* 1. Encabezado con círculo de iniciales y saludo */}
        <div className="flex items-center gap-3.5">
          <Skeleton className="size-12 shrink-0 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3.5 w-20" />
            <Skeleton className="h-6 w-48 max-w-[75%]" />
          </div>
        </div>

        {/* 2. Tarjeta "Tu saldo" */}
        <Skeleton className="h-44 w-full rounded-[20px]" />

        {/* 3. Botón principal del QR */}
        <Skeleton className="h-16 w-full rounded-2xl" />

        {/* 4. Mapa en vivo incrustado */}
        <div className="space-y-2.5">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-[360px] w-full rounded-2xl" />
        </div>

        {/* 5. Dos tarjetas de muelles en vivo */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-4 w-32" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <SkeletonCard lines={3} />
            <SkeletonCard lines={3} />
          </div>
        </div>

        {/* 6. Accesos rápidos (3 tarjetas) */}
        <div className="space-y-3">
          <Skeleton className="h-5 w-36" />
          <div className="grid gap-3 sm:grid-cols-2">
            {SHORTCUT_PLACEHOLDERS.map((index) => (
              <div
                key={index}
                className="border-line flex items-center gap-3.5 rounded-2xl border bg-white p-4 shadow-xs"
              >
                <Skeleton className="size-11 shrink-0 rounded-xl" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-36 max-w-[75%]" />
                  <Skeleton className="h-3 w-48 max-w-[90%]" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </SkeletonRegion>
    </main>
  );
}
