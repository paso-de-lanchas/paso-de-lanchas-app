import { Skeleton, SkeletonList, SkeletonRegion } from "@/components/ui/skeleton";

export default function PassengerNotificationsLoading() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-4 pt-[max(env(safe-area-inset-top),1.25rem)] pb-6">
      <SkeletonRegion label="Cargando notificaciones…" className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Skeleton className="size-11 rounded-full" />
            <Skeleton className="h-7 w-40" />
          </div>
          <Skeleton className="h-5 w-36" />
        </div>
        <SkeletonList count={4} lines={2} />
      </SkeletonRegion>
    </main>
  );
}
