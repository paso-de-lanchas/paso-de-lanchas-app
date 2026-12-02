import { SkeletonQr } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <main className="mx-auto flex max-w-md flex-col items-center gap-4 p-6">
      <SkeletonQr />
    </main>
  );
}
