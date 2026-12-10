"use client";

import { type ClipboardEvent, type ComponentPropsWithoutRef, useState } from "react";

import { PHONE_INPUT_PROPS, sanitizeMexicanPhoneInput } from "@/domain/shared/input-limits";

export interface PhoneInputProps extends Omit<
  ComponentPropsWithoutRef<"input">,
  "type" | "inputMode" | "minLength" | "maxLength" | "pattern" | "defaultValue"
> {
  defaultValue?: string;
}

/**
 * Campo de celular mexicano a 10 dígitos:
 * - Solo permite dígitos al escribir.
 * - Al pegar formatos como "229 123 4567" o "+52 (229) 123-4567", normaliza a 10 dígitos antes de
 *   que `maxLength={10}` trunque el texto.
 */
export function PhoneInput({
  defaultValue = "",
  value: controlledValue,
  onChange,
  onPaste,
  title = "Escribe un celular válido a 10 dígitos.",
  ...rest
}: PhoneInputProps) {
  const isControlled = controlledValue !== undefined;
  const [internalValue, setInternalValue] = useState(() => sanitizeMexicanPhoneInput(defaultValue));
  const currentValue = isControlled ? String(controlledValue) : internalValue;

  function handleChange(event: React.ChangeEvent<HTMLInputElement>) {
    const cleaned = sanitizeMexicanPhoneInput(event.target.value);
    if (!isControlled) {
      setInternalValue(cleaned);
    }
    if (event.target.value !== cleaned) {
      const input = event.target;
      input.value = cleaned;
      // Autocompletado o texto con espacios: el formulario revisó la validez con el valor sin
      // limpiar; se avisa de nuevo para que `useFormValidity` vea los 10 dígitos.
      queueMicrotask(() => {
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
    }
    onChange?.(event);
  }

  function handlePaste(event: ClipboardEvent<HTMLInputElement>) {
    const pasted = event.clipboardData.getData("text");
    if (!pasted) {
      onPaste?.(event);
      return;
    }
    event.preventDefault();
    const input = event.currentTarget;
    const start = input.selectionStart ?? currentValue.length;
    const end = input.selectionEnd ?? currentValue.length;
    const merged = currentValue.slice(0, start) + pasted + currentValue.slice(end);
    const cleaned = sanitizeMexicanPhoneInput(merged);
    if (!isControlled) {
      setInternalValue(cleaned);
    }
    input.value = cleaned;
    queueMicrotask(() => {
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    onPaste?.(event);
  }

  // Sin `maxLength` nativo: contaría los espacios antes de limpiarlos y cortaría dígitos al
  // teclear "921 123 4567". El recorte a 10 dígitos lo hace `sanitizeMexicanPhoneInput`, y
  // `pattern` + Zod en el servidor exigen exactamente 10.
  const { maxLength: _nativeMaxLength, ...phoneProps } = PHONE_INPUT_PROPS;
  void _nativeMaxLength;

  return (
    <input
      {...phoneProps}
      {...rest}
      title={title}
      value={currentValue}
      onChange={handleChange}
      onPaste={handlePaste}
    />
  );
}
