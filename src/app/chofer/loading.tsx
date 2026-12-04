import { Skeleton, SkeletonList, SkeletonRegion } from "@/components/ui/skeleton";

export function ChoferLoadingSkeleton() {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-4 px-4 pt-[max(env(safe-area-inset-top),1.25rem)] pb-[max(env(safe-area-inset-bottom),1.5rem)]">
      <SkeletonRegion label="Cargando tus embarcaciones…" className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="space-y-1.5">
            <Skeleton className="h-3.5 w-36" />
            <Skeleton className="h-7 w-52" />
          </div>
          <Skeleton className="h-11 w-16 rounded-xl" />
        </div>
        <SkeletonList count={2} lines={2} hasAction />
        <Skeleton className="h-16 w-full rounded-[14px]" />
      </SkeletonRegion>
    </main>
  );
}

export default function ChoferLoading() {
  return <ChoferLoadingSkeleton />;
}
