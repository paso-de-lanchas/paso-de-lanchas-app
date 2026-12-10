import Link, { type LinkProps } from "next/link";
import type { ButtonHTMLAttributes, ReactNode } from "react";

import { cn } from "@/lib/utils";

export type BoatButtonTone = "brand" | "accent";

interface BoatHullProps {
  tone: BoatButtonTone;
  disabled?: boolean;
}

/**
 * Silueta de casco de lancha: popa recta a la izquierda, proa en punta hacia la derecha
 * y línea de flotación sutil. Va como capa decorativa (`aria-hidden`) dentro del control
 * para que el área táctil y el anillo de foco (`focus-visible`) nunca queden recortados.
 */
function BoatHull({ tone, disabled = false }: BoatHullProps) {
  const fillClass = disabled
    ? "bg-line-strong/35"
    : tone === "accent"
      ? "bg-brand-accent group-hover:bg-brand"
      : "bg-brand group-hover:bg-brand-hover";

  return (
    <span
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute inset-0 transition-[filter] duration-150",
        disabled
          ? "filter-none"
          : tone === "accent"
            ? "[filter:drop-shadow(0_4px_12px_rgb(11_94_112/0.26))]"
            : "[filter:drop-shadow(0_4px_12px_rgb(11_60_93/0.22))]",
      )}
    >
      <span
        className={cn(
          "boat-hull relative block h-full w-full overflow-hidden transition-colors duration-150",
          fillClass,
        )}
      >
        {/* Línea de flotación sutil */}
        {!disabled && (
          <span
            className={cn(
              "absolute inset-x-0 bottom-1.5 h-[2px]",
              tone === "accent" ? "bg-[#7be0f0]/40" : "bg-sky/35",
            )}
          />
        )}
      </span>
    </span>
  );
}

const baseInteractiveClass =
  "boat-btn group relative inline-flex min-h-14 w-full touch-manipulation items-center justify-center rounded-2xl outline-none focus-visible:ring-4 focus-visible:ring-brand-accent/40 focus-visible:ring-offset-2";

export interface BoatButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  tone?: BoatButtonTone;
  children: ReactNode;
}

/**
 * Botón principal con silueta de casco de lancha.
 * Pensado solo para acciones principales del pasajero y formularios de cuenta.
 */
export function BoatButton({
  tone = "brand",
  disabled,
  className,
  children,
  type = "button",
  ...rest
}: BoatButtonProps) {
  const isDisabled = Boolean(disabled);
  return (
    <button
      type={type}
      disabled={isDisabled}
      aria-disabled={isDisabled || undefined}
      className={cn(
        baseInteractiveClass,
        isDisabled ? "text-ink-muted cursor-not-allowed" : "cursor-pointer text-white",
        className,
      )}
      {...rest}
    >
      <BoatHull tone={tone} disabled={isDisabled} />
      <span className="relative z-10 flex w-full items-center justify-center gap-2 py-3 pr-9 pl-5 text-lg font-bold">
        {children}
      </span>
    </button>
  );
}

export interface BoatLinkProps extends Omit<LinkProps, "className"> {
  tone?: BoatButtonTone;
  className?: string;
  contentClassName?: string;
  "aria-label"?: string;
  "aria-describedby"?: string;
  children: ReactNode;
}

/** Enlace de acción principal con la misma silueta de casco de lancha. */
export function BoatLink({
  tone = "accent",
  className,
  contentClassName,
  children,
  ...rest
}: BoatLinkProps) {
  return (
    <Link
      className={cn(baseInteractiveClass, "min-h-16 cursor-pointer text-white", className)}
      {...rest}
    >
      <BoatHull tone={tone} />
      <span
        className={cn(
          "relative z-10 flex w-full items-center justify-center gap-3 py-3.5 pr-10 pl-5",
          contentClassName,
        )}
      >
        {children}
      </span>
    </Link>
  );
}
