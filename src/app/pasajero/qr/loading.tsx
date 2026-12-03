import { SkeletonQr } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-3.5 px-4 pt-[max(env(safe-area-inset-top),1rem)] pb-6">
      <SkeletonQr />
    </main>
  );
}
