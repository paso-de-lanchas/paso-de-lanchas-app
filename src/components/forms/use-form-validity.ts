"use client";

import { type RefObject, useEffect, useState } from "react";

/**
 * Observa la validez HTML nativa (`form.checkValidity()`) de un `<form>` en vivo.
 * Inicia en `false` y recalcula al montar vía `requestAnimationFrame` (evita `setState`
 * síncrono dentro de efectos) y ante eventos `input`, `change` y `animationstart` (autocompletado).
 */
export function useFormValidity(
  formRef: RefObject<HTMLFormElement | null>,
  watch?: unknown,
): boolean {
  const [isValid, setIsValid] = useState(false);

  useEffect(() => {
    const form = formRef.current;
    if (!form) return;

    const update = () => {
      setIsValid(form.checkValidity());
    };

    const rafId = window.requestAnimationFrame(update);
    form.addEventListener("input", update);
    form.addEventListener("change", update);
    form.addEventListener("animationstart", update);
    form.addEventListener("focusin", update);

    return () => {
      window.cancelAnimationFrame(rafId);
      form.removeEventListener("input", update);
      form.removeEventListener("change", update);
      form.removeEventListener("animationstart", update);
      form.removeEventListener("focusin", update);
    };
  }, [formRef, watch]);

  return isValid;
}
