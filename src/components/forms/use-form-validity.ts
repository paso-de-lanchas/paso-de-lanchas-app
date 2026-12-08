"use client";

import { type RefObject, useEffect, useState } from "react";

import { describeFormIssues } from "./form-issues";

export interface FormValidation {
  isValid: boolean;
  /** Motivos legibles por los que el formulario aún no se puede enviar (máximo uno por campo). */
  issues: string[];
}

const INITIAL: FormValidation = { isValid: false, issues: [] };

function sameValidation(a: FormValidation, b: FormValidation): boolean {
  return (
    a.isValid === b.isValid &&
    a.issues.length === b.issues.length &&
    a.issues.every((issue, index) => issue === b.issues[index])
  );
}

/**
 * Observa la validez HTML nativa de un `<form>` en vivo y explica qué falta.
 *
 * El cálculo se programa con `setTimeout(0)` y nunca dentro del mismo evento `input`: si
 * se actualizara el estado de forma síncrona, React volvería a dibujar el formulario **antes** de
 * procesar el `onChange` del campo y regresaría un campo controlado a su valor anterior (así se
 * perdía la tercera letra de las placas justo cuando el formulario pasaba a ser válido). No se usa
 * `requestAnimationFrame` porque el navegador lo pausa en pestañas ocultas y el Enter llegaba con
 * el botón aún deshabilitado.
 */
export function useFormValidation(
  formRef: RefObject<HTMLFormElement | null>,
  watch?: unknown,
): FormValidation {
  const [validation, setValidation] = useState<FormValidation>(INITIAL);

  useEffect(() => {
    const form = formRef.current;
    if (!form) return;

    let timerId = 0;
    const schedule = () => {
      window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        const next: FormValidation = {
          isValid: form.checkValidity(),
          issues: describeFormIssues(form),
        };
        setValidation((prev) => (sameValidation(prev, next) ? prev : next));
      }, 0);
    };

    schedule();
    form.addEventListener("input", schedule);
    form.addEventListener("change", schedule);
    form.addEventListener("animationstart", schedule);
    form.addEventListener("focusin", schedule);

    return () => {
      window.clearTimeout(timerId);
      form.removeEventListener("input", schedule);
      form.removeEventListener("change", schedule);
      form.removeEventListener("animationstart", schedule);
      form.removeEventListener("focusin", schedule);
    };
  }, [formRef, watch]);

  return validation;
}

/** Atajo para los formularios que solo necesitan saber si son válidos. */
export function useFormValidity(
  formRef: RefObject<HTMLFormElement | null>,
  watch?: unknown,
): boolean {
  return useFormValidation(formRef, watch).isValid;
}
