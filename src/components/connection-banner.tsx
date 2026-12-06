"use client";

import { useSyncExternalStore } from "react";

function subscribe(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

function useOnline(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true, // en el servidor se asume con conexión, para que ambos dibujen lo mismo
  );
}

export function ConnectionBanner() {
  if (useOnline()) return null;
  return (
    <p
      role="status"
      className="bg-amber-100 px-4 py-2 text-center text-sm font-medium text-amber-900"
    >
      Sin conexión. Mostrando la última información guardada.
    </p>
  );
}
