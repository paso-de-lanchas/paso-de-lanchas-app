"use client";

import { useEffect, useRef, useState, useTransition } from "react";

import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { performClientLogout } from "@/lib/auth/client-logout";

/**
 * Intercepta el botón «Atrás» del navegador únicamente en la pantalla de inicio de cada rol
 * (`/pasajero`, `/chofer`, `/admin`, `/superadmin`). Pregunta si el usuario desea cerrar sesión
 * antes de salir; si elige «Quedarme», repone la entrada del historial para volver a preguntar.
 */
export function HomeBackGuard() {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const loggingOutRef = useRef(false);

  useEffect(() => {
    const pushGuardState = () => {
      const currentState =
        typeof window.history.state === "object" && window.history.state !== null
          ? (window.history.state as Record<string, unknown>)
          : {};
      if (!currentState.__homeBackGuard) {
        window.history.pushState(
          { ...currentState, __homeBackGuard: true },
          "",
          window.location.href,
        );
      }
    };

    pushGuardState();

    const handlePopState = () => {
      if (loggingOutRef.current) return;
      setConfirmOpen(true);
    };

    window.addEventListener("popstate", handlePopState);
    return () => {
      window.removeEventListener("popstate", handlePopState);
    };
  }, []);

  function handleStay() {
    setConfirmOpen(false);
    const currentState =
      typeof window.history.state === "object" && window.history.state !== null
        ? (window.history.state as Record<string, unknown>)
        : {};
    window.history.pushState({ ...currentState, __homeBackGuard: true }, "", window.location.href);
  }

  function handleConfirmLogout() {
    loggingOutRef.current = true;
    startTransition(async () => {
      await performClientLogout();
    });
  }

  return (
    <ConfirmDialog
      open={confirmOpen}
      title="¿Quieres cerrar sesión?"
      description="Si sales desde el inicio se cerrará tu sesión en este dispositivo."
      confirmLabel="Sí, cerrar sesión"
      cancelLabel="Quedarme"
      tone="danger"
      pending={isPending}
      onConfirm={handleConfirmLogout}
      onCancel={handleStay}
    />
  );
}
