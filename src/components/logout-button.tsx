"use client";

import { LogOut } from "lucide-react";
import { useState, useTransition } from "react";

import { logoutAction } from "@/app/login/actions";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { clearOfflineData } from "@/lib/offline-storage";

const variantClass = {
  /** Enlace discreto (menús y pies de página). */
  link: "text-brand-accent decoration-brand-accent/40 hover:decoration-brand-accent focus-visible:ring-brand-accent/40 inline-flex min-h-11 cursor-pointer touch-manipulation items-center rounded px-1 font-bold underline underline-offset-4 outline-none focus-visible:ring-2",
  /** Botón rojo destacado (p. ej. junto al perfil en Mi cuenta). */
  danger:
    "pressable bg-[#b91c1c] hover:bg-[#991b1b] focus-visible:ring-[#b91c1c]/40 inline-flex min-h-11 min-w-11 shrink-0 cursor-pointer touch-manipulation items-center justify-center gap-1.5 rounded-xl px-3.5 max-sm:px-0 text-sm font-bold text-white shadow-[0_2px_8px_rgb(163_32_32/0.25)] outline-none focus-visible:ring-4",
  /** Botón discreto sobre la barra azul marino de administración. */
  topbar:
    "pressable inline-flex min-h-10 shrink-0 cursor-pointer touch-manipulation items-center justify-center gap-1.5 rounded-lg border border-white/30 bg-white/10 px-3 text-xs font-bold text-white transition-colors duration-150 hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-white/60 outline-none sm:text-sm",
  /** Botón blanco con borde de alto contraste para la cabecera móvil del chofer. */
  chofer:
    "pressable border-line text-ink hover:bg-surface focus-visible:ring-brand-accent/40 inline-flex min-h-11 shrink-0 cursor-pointer touch-manipulation items-center justify-center gap-1.5 rounded-xl border bg-white px-3.5 text-sm font-bold shadow-2xs outline-none focus-visible:ring-4",
} as const;

export function LogoutButton({ variant = "link" }: { variant?: keyof typeof variantClass }) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  function handleConfirmLogout() {
    startTransition(async () => {
      await clearOfflineData(); // primero borrar del celular el QR y los datos sin conexión
      await logoutAction(); // luego cerrar sesión en el servidor
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setConfirmOpen(true)}
        disabled={isPending}
        className={variantClass[variant]}
      >
        {variant === "danger" && <LogOut className="size-5 shrink-0" aria-hidden="true" />}
        {variant === "chofer" ? (
          <>
            Salir<span className="sr-only"> (Cerrar sesión)</span>
          </>
        ) : (
          /* En celulares angostos el botón rojo queda solo con el ícono para no cortar el nombre;
             el texto sigue ahí para lectores de pantalla. */
          <span className={variant === "danger" ? "max-sm:sr-only" : undefined}>Cerrar sesión</span>
        )}
      </button>

      <ConfirmDialog
        open={confirmOpen}
        title="¿Cerrar sesión?"
        description="Tendrás que volver a entrar con tu correo y contraseña."
        confirmLabel="Sí, cerrar sesión"
        tone="danger"
        pending={isPending}
        onConfirm={handleConfirmLogout}
        onCancel={() => setConfirmOpen(false)}
      />
    </>
  );
}
