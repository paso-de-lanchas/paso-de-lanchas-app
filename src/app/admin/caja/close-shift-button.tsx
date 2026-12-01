"use client";

import { useActionState } from "react";

import { closeCashShiftAction, type CloseShiftState } from "./actions";

export function CloseShiftButton({ hasOpenShift }: { hasOpenShift: boolean }) {
  const [state, formAction, pending] = useActionState<CloseShiftState, FormData>(
    () => closeCashShiftAction(),
    { status: "idle" },
  );

  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        if (!window.confirm("¿Cerrar el turno de caja? La siguiente operación abrirá uno nuevo.")) {
          event.preventDefault();
        }
      }}
      className="flex flex-col gap-2"
    >
      {hasOpenShift && (
        <button
          type="submit"
          disabled={pending}
          className="bg-brand self-start rounded-xl px-4 py-2 text-sm font-bold text-white disabled:opacity-60"
        >
          {pending ? "Cerrando turno…" : "Cerrar turno de caja"}
        </button>
      )}
      {state.status !== "idle" && (
        <p
          role={state.status === "error" ? "alert" : "status"}
          className={
            state.status === "error"
              ? "rounded-lg bg-rose-50 p-3 text-sm text-rose-800"
              : "rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800"
          }
        >
          {state.message}
        </p>
      )}
    </form>
  );
}
