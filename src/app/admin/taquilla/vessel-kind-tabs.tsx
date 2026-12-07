"use client";

import { Ship } from "lucide-react";
import { useRouter } from "next/navigation";

import type { VesselKind } from "@/domain/fares/fare";

const OPTIONS: Array<{ kind: VesselKind; slug: "lancha" | "transbordador"; label: string }> = [
  { kind: "BOAT", slug: "lancha", label: "Lancha" },
  { kind: "FERRY", slug: "transbordador", label: "Transbordador" },
];

export function VesselKindTabs({ selected }: { selected: VesselKind }) {
  const router = useRouter();

  return (
    <div
      role="group"
      aria-label="Tipo de embarcación en taquilla"
      className="border-line inline-flex w-full rounded-2xl border bg-white p-1.5 shadow-xs sm:w-auto print:hidden"
    >
      {OPTIONS.map((option) => {
        const active = selected === option.kind;
        return (
          <button
            key={option.kind}
            type="button"
            aria-pressed={active}
            onClick={() => router.push(`/admin/taquilla?tipo=${option.slug}`)}
            className={`inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl px-5 text-sm font-bold transition-colors sm:flex-none ${
              active ? "bg-brand text-white shadow-xs" : "text-ink hover:bg-surface bg-transparent"
            }`}
          >
            <Ship className="size-4" aria-hidden="true" />
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
