"use client";

import { logoutAction } from "@/app/login/actions";
import { clearStoredQrCredentials } from "@/lib/qr-storage";

export function LogoutButton() {
  return (
    <form
      action={async () => {
        await clearStoredQrCredentials(); // primero borrar el secreto del celular
        await logoutAction(); // luego cerrar sesión en el servidor
      }}
    >
      <button
        type="submit"
        className="text-brand-accent decoration-brand-accent/40 hover:decoration-brand-accent focus-visible:ring-brand-accent/40 inline-flex min-h-11 cursor-pointer touch-manipulation items-center rounded px-1 font-bold underline underline-offset-4 outline-none focus-visible:ring-2"
      >
        Cerrar sesión
      </button>
    </form>
  );
}
