import { SkeletonHeader, SkeletonList, SkeletonRegion } from "@/components/ui/skeleton";

/** Skeleton genérico de sección mientras se verifica la sesión (y su rol) en el servidor. */
export function SectionLoading() {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-10">
      <SkeletonRegion label="Cargando sección…" className="space-y-6">
        <SkeletonHeader showBack={false} />
        <SkeletonList count={3} lines={2} />
      </SkeletonRegion>
    </main>
  );
}
