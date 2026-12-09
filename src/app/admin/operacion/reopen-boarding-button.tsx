"use client";

import { RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { reopenBoardingAction } from "./actions";

export function ReopenBoardingButton({ departureId }: { departureId: string }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  const handleReopen = () => {
    setFeedback(null);
    startTransition(async () => {
      const result = await reopenBoardingAction(departureId);
      setFeedback(result);
      if (result.ok) {
        router.refresh();
      }
    });
  };

  return (
    <div className="flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={handleReopen}
        disabled={isPending}
        className="bg-brand hover:bg-brand-hover inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-lg px-3 text-xs font-bold text-white disabled:opacity-50 sm:min-h-9"
      >
        <RotateCcw className="size-3.5" aria-hidden="true" />
        {isPending ? "Reabriendo…" : "Reabrir abordaje"}
      </button>
      {feedback && (
        <p
          role={feedback.ok ? "status" : "alert"}
          aria-label="Resultado de reabrir abordaje"
          className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
            feedback.ok ? "bg-success-bg text-success-ink" : "bg-danger-bg text-danger-ink"
          }`}
        >
          {feedback.message}
        </p>
      )}
    </div>
  );
}
