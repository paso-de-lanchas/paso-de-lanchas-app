"use client";

import { useEffect, useState } from "react";

import { cn } from "@/lib/utils";

export interface TypewriterTextProps {
  /** Texto completo a escribir letra por letra. */
  text: string;
  /** Velocidad base en ms por letra (default: 56 ms, con leve variación natural 46–70 ms). */
  speedMs?: number;
  /** Retraso inicial en ms antes de empezar a escribir (default: 160 ms). */
  initialDelayMs?: number;
  /** Subcadena tras la cual hacer una breve pausa natural (p. ej. "Bienvenido a"). */
  pauseAfter?: string;
  /** Duración de esa pausa en ms (default: 220 ms). */
  pauseMs?: number;
  className?: string;
}

/**
 * Texto con efecto de escritura una sola vez por carga.
 * - Accesibilidad: los lectores de pantalla reciben el texto completo desde el inicio.
 * - Sin saltos de diseño (CLS = 0): el texto final invisible reserva el espacio exacto.
 * - prefers-reduced-motion: muestra el texto completo de inmediato y sin cursor.
 */
export function TypewriterText({
  text,
  speedMs = 56,
  initialDelayMs = 160,
  pauseAfter,
  pauseMs = 220,
  className,
}: TypewriterTextProps) {
  const [count, setCount] = useState(0);
  const [done, setDone] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;

    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

    const finishImmediately = () => {
      if (cancelled) return;
      if (timerId !== null) {
        clearTimeout(timerId);
        timerId = null;
      }
      setReducedMotion(true);
      setCount(text.length);
      setDone(true);
    };

    if (mediaQuery.matches) {
      queueMicrotask(finishImmediately);
      return () => {
        cancelled = true;
      };
    }

    const foundPauseAt = pauseAfter ? text.indexOf(pauseAfter) : -1;
    const pauseIndex = foundPauseAt >= 0 && pauseAfter ? foundPauseAt + pauseAfter.length : -1;

    const scheduleNext = (nextCount: number) => {
      if (cancelled) return;
      if (nextCount > text.length) {
        setDone(true);
        return;
      }

      // Leve variación determinista (~±12 ms) para un ritmo natural de escritura.
      const jitter = ((nextCount * 17) % 25) - 10;
      const isPausePoint = pauseAfter && pauseIndex > 0 && nextCount === pauseIndex + 1;
      const delay = Math.max(35, speedMs + jitter) + (isPausePoint ? pauseMs : 0);

      timerId = setTimeout(() => {
        if (cancelled) return;
        setCount(nextCount);
        if (nextCount >= text.length) {
          setDone(true);
        } else {
          scheduleNext(nextCount + 1);
        }
      }, delay);
    };

    timerId = setTimeout(() => {
      if (cancelled) return;
      setCount(1);
      if (text.length <= 1) {
        setDone(true);
      } else {
        scheduleNext(2);
      }
    }, initialDelayMs);

    const handleMotionChange = (event: MediaQueryListEvent) => {
      if (event.matches) finishImmediately();
    };
    mediaQuery.addEventListener("change", handleMotionChange);

    return () => {
      cancelled = true;
      if (timerId !== null) clearTimeout(timerId);
      mediaQuery.removeEventListener("change", handleMotionChange);
    };
  }, [text, speedMs, initialDelayMs, pauseAfter, pauseMs]);

  const visibleText = text.slice(0, count);

  return (
    <span className={cn("relative block", className)}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" className="invisible select-none">
        {text}
      </span>
      <span aria-hidden="true" className="absolute inset-0">
        {visibleText}
        {!reducedMotion && (
          <span
            className={cn(
              "bg-brand-accent ml-0.5 inline-block h-[0.88em] w-[2.5px] translate-y-[0.08em] rounded-full align-baseline transition-opacity duration-300",
              done ? "opacity-0" : "typewriter-cursor opacity-100",
            )}
          />
        )}
      </span>
    </span>
  );
}
