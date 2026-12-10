"use client";

import { ChevronRight, LogOut } from "lucide-react";
import { useState, useTransition } from "react";

import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { clearClientSessionData } from "@/lib/auth/client-logout";

import { signOutEverywhereAction } from "./actions";

export function SignOutEverywhereButton() {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  function handleConfirm() {
    startTransition(async () => {
      await clearClientSessionData();
      await signOutEverywhereAction();
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setConfirmOpen(true)}
        disabled={isPending}
        className="pressable border-line hover:border-danger-ink/40 focus-visible:ring-brand-accent/40 text-danger-ink mt-2.5 flex min-h-12 w-full cursor-pointer touch-manipulation items-center justify-between gap-3 rounded-xl border bg-white px-4 py-2.5 text-left text-sm font-bold outline-none focus-visible:ring-4 disabled:opacity-50"
      >
        <span className="flex items-center gap-2.5">
          <LogOut className="size-4 shrink-0" aria-hidden="true" />
          Cerrar sesión en todos mis dispositivos
        </span>
        <ChevronRight className="size-4 shrink-0 opacity-70" aria-hidden="true" />
      </button>

      <ConfirmDialog
        open={confirmOpen}
        title="¿Cerrar sesión en todos tus dispositivos?"
        description="Se cerrará tu sesión en todos los celulares y computadoras, y tu código QR dejará de funcionar. Úsalo si perdiste tu celular. Tendrás que volver a iniciar sesión."
        confirmLabel="Cerrar sesión en todos"
        tone="danger"
        pending={isPending}
        onConfirm={handleConfirm}
        onCancel={() => setConfirmOpen(false)}
      />
    </>
  );
}
