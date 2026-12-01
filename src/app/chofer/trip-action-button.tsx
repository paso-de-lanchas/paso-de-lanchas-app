"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

export type TripAction = (
  departureId: string,
) => Promise<{ ok: true } | { ok: false; message: string }>;

export function TripActionButton({
  departureId,
  action,
  label,
  pendingLabel,
  confirmMessage,
  variant = "primary",
}: {
  departureId: string;
  action: TripAction;
  label: string;
  pendingLabel: string;
  confirmMessage?: string;
  variant?: "primary" | "outline";
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function handleClick() {
    if (confirmMessage && !window.confirm(confirmMessage)) return;
    setError(null);
    startTransition(async () => {
      const result = await action(departureId);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      router.refresh();
    });
  }

  const style =
    variant === "primary" ? "bg-brand text-white" : "border-2 border-brand bg-white text-brand";

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={handleClick}
        disabled={pending}
        className={`flex min-h-14 w-full items-center justify-center rounded-xl px-4 text-lg font-semibold disabled:opacity-60 ${style}`}
      >
        {pending ? pendingLabel : label}
      </button>
      {error && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
