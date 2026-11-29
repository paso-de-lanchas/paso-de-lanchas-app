"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

export type StartTripAction = (
  departureId: string,
) => Promise<{ ok: true } | { ok: false; message: string }>;

export function StartTripButton({
  departureId,
  action,
}: {
  departureId: string;
  action: StartTripAction;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function handleClick() {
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

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={handleClick}
        disabled={pending}
        className="bg-brand flex min-h-14 w-full items-center justify-center rounded-xl px-4 text-lg font-semibold text-white disabled:opacity-60"
      >
        {pending ? "Iniciando…" : "Iniciar viaje"}
      </button>
      {error && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
