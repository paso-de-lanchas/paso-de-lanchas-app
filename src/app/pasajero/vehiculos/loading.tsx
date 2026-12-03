import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";

export default function PassengerVehiclesLoading() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-4 pt-[max(env(safe-area-inset-top),1rem)] pb-6">
      <SkeletonRegion label="Cargando tus vehículos…" className="flex flex-col gap-3.5">
        <div className="flex items-center gap-2.5">
          <Skeleton className="size-11 shrink-0 rounded-full" />
          <Skeleton className="h-7 w-40" />
        </div>
        <Skeleton className="h-4 w-full" />
        <div className="border-line flex items-center gap-3 rounded-2xl border bg-white p-3.5">
          <Skeleton className="size-12 shrink-0 rounded-xl" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-3.5 w-32" />
          </div>
          <Skeleton className="size-11 shrink-0 rounded-[10px]" />
        </div>
        <div className="border-line flex items-center gap-3 rounded-2xl border bg-white p-3.5">
          <Skeleton className="size-12 shrink-0 rounded-xl" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-3.5 w-28" />
          </div>
          <Skeleton className="size-11 shrink-0 rounded-[10px]" />
        </div>
        <Skeleton className="h-[54px] w-full rounded-[14px]" />
      </SkeletonRegion>
    </main>
  );
}
