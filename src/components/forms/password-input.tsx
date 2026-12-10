"use client";

import { Eye, EyeOff } from "lucide-react";
import { useState, type InputHTMLAttributes } from "react";

import { cn } from "@/lib/utils";

/**
 * Campo de contraseña con botón para mostrarla u ocultarla (útil en el celular, donde es fácil
 * equivocarse al escribir). El botón no roba el foco del campo y anuncia su estado (aria-pressed).
 */
export function PasswordInput({
  className,
  id,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & { id: string }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <input
        {...props}
        id={id}
        type={visible ? "text" : "password"}
        className={cn(className, "pr-14")}
        // Si se muestra, que el teclado no corrija ni ponga mayúsculas.
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        onMouseDown={(event) => event.preventDefault()}
        aria-pressed={visible}
        aria-controls={id}
        aria-label={visible ? "Ocultar contraseña" : "Mostrar contraseña"}
        className="pressable text-ink-muted hover:text-ink focus-visible:ring-brand-accent/40 absolute inset-y-0 right-1 my-auto flex size-11 cursor-pointer touch-manipulation items-center justify-center rounded-lg outline-none focus-visible:ring-2"
      >
        {visible ? (
          <EyeOff className="size-5" aria-hidden="true" />
        ) : (
          <Eye className="size-5" aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
