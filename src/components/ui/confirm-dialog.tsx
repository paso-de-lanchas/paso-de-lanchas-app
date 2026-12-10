"use client";

import { useEffect, useId, useRef } from "react";

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: "default" | "danger";
  pending?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Diálogo modal de confirmación accesible sobre `<dialog>` nativo:
 * atrapa el foco, cierra con Esc, atenúa el fondo, devuelve el foco al botón que lo abrió
 * y respeta `prefers-reduced-motion`.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = "Cancelar",
  tone = "default",
  pending = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (document.activeElement instanceof HTMLElement) {
        previousFocusRef.current = document.activeElement;
      }
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
      previousFocusRef.current?.focus();
      previousFocusRef.current = null;
    }
  }, [open]);

  if (!open) {
    return <dialog ref={dialogRef} className="hidden" aria-hidden="true" />;
  }

  const confirmClass =
    tone === "danger"
      ? "pressable bg-[#b91c1c] hover:bg-[#991b1b] focus-visible:ring-[#b91c1c]/40 text-white"
      : "pressable bg-brand hover:bg-brand-hover focus-visible:ring-brand-accent/40 text-white";

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) onCancel();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current && !pending) {
          onCancel();
        }
      }}
      className="border-line text-ink m-auto w-[min(92vw,420px)] rounded-2xl border bg-white p-6 shadow-xl backdrop:bg-[#0f2433]/55 backdrop:backdrop-blur-[2px] motion-reduce:transition-none"
    >
      <div className="flex flex-col gap-3">
        <h2 id={titleId} className="font-heading text-ink text-lg leading-snug font-bold">
          {title}
        </h2>
        <p id={descriptionId} className="text-ink-muted text-sm leading-relaxed">
          {description}
        </p>
        <div className="mt-3 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            disabled={pending}
            onClick={onCancel}
            className="pressable border-line-strong text-ink hover:bg-surface focus-visible:ring-brand-accent/40 inline-flex min-h-11 cursor-pointer touch-manipulation items-center justify-center rounded-xl border bg-white px-4 text-sm font-bold outline-none focus-visible:ring-4 disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={pending}
            aria-busy={pending}
            onClick={onConfirm}
            className={`inline-flex min-h-11 cursor-pointer touch-manipulation items-center justify-center rounded-xl px-4 text-sm font-bold outline-none focus-visible:ring-4 disabled:opacity-50 ${confirmClass}`}
          >
            {pending ? "Procesando…" : confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
