"use client";

import { CircleAlert, LoaderCircle } from "lucide-react";
import { type InputHTMLAttributes, useState } from "react";

import { prepareImageFile } from "@/lib/images/prepare-image";

type NativeProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "onChange" | "accept">;

interface ImageFileInputProps extends NativeProps {
  id: string;
  name: string;
  /** Recibe la foto ya preparada (reducida si hacía falta) o `null` si se quitó o no sirve. */
  onFileReady?: (file: File | null) => void;
}

/**
 * `<input type="file">` para fotos que, al elegir la imagen, la reduce en el navegador
 * (`prepareImageFile`) y reemplaza el archivo del campo antes de enviar el formulario. Si la foto
 * no se puede usar, vacía el campo y explica por qué (p. ej. "pesa 7.2 MB y el máximo es 5 MB").
 */
export function ImageFileInput({ id, name, onFileReady, className, ...rest }: ImageFileInputProps) {
  const [status, setStatus] = useState<"idle" | "working" | "error">("idle");
  const [message, setMessage] = useState("");
  const errorId = `${id}-photo-error`;

  async function handleChange(event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const original = input.files?.[0];
    if (!original) {
      setStatus("idle");
      onFileReady?.(null);
      return;
    }

    setStatus("working");
    input.setCustomValidity("Espera a que se prepare la foto.");
    const result = await prepareImageFile(original);
    input.setCustomValidity("");

    if (!result.ok) {
      input.value = "";
      setStatus("error");
      setMessage(result.message);
      onFileReady?.(null);
      return;
    }

    if (result.file !== original && typeof DataTransfer !== "undefined") {
      const transfer = new DataTransfer();
      transfer.items.add(result.file);
      input.files = transfer.files;
    }
    setStatus("idle");
    onFileReady?.(result.file);
    // Avisa al formulario (validación en vivo) que el campo cambió.
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }

  const describedBy = [rest["aria-describedby"], status === "error" ? errorId : null]
    .filter(Boolean)
    .join(" ");

  return (
    <>
      <input
        {...rest}
        id={id}
        name={name}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/*"
        onChange={handleChange}
        aria-invalid={status === "error" || undefined}
        aria-describedby={describedBy || undefined}
        className={className}
      />
      {status === "working" && (
        <p className="text-ink-muted flex items-center gap-1.5 text-xs" aria-live="polite">
          <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
          Preparando la foto…
        </p>
      )}
      {status === "error" && (
        <p
          id={errorId}
          role="alert"
          className="text-danger-ink flex items-start gap-1.5 text-xs font-semibold"
        >
          <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          {message}
        </p>
      )}
    </>
  );
}
