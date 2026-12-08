import { describe, expect, it } from "vitest";

import { type FieldIssueInput, messageForFieldIssue } from "./form-issues";

const VALID: FieldIssueInput["validity"] = {
  valueMissing: false,
  typeMismatch: false,
  patternMismatch: false,
  tooShort: false,
  tooLong: false,
  rangeUnderflow: false,
  rangeOverflow: false,
  stepMismatch: false,
  badInput: false,
  customError: false,
};

function issue(partial: Partial<FieldIssueInput>, validity: Partial<FieldIssueInput["validity"]>) {
  return messageForFieldIssue({
    label: "Placas",
    type: "text",
    ...partial,
    validity: { ...VALID, ...validity },
  });
}

describe("messageForFieldIssue", () => {
  it("explica el campo que falta", () => {
    expect(issue({ label: "Color" }, { valueMissing: true })).toBe("Falta color.");
  });

  it("usa la ayuda del campo cuando tiene caracteres no permitidos", () => {
    expect(
      issue(
        { hint: "Solo letras, números y guiones (entre 3 y 10 caracteres)." },
        { patternMismatch: true },
      ),
    ).toBe("Placas: solo letras, números y guiones (entre 3 y 10 caracteres).");
    expect(issue({}, { patternMismatch: true })).toBe("Placas: tiene caracteres no permitidos.");
  });

  it("explica longitud, correo y rangos", () => {
    expect(issue({ minLength: 3 }, { tooShort: true })).toBe(
      "Placas: escribe al menos 3 caracteres.",
    );
    expect(issue({ label: "Correo", type: "email" }, { typeMismatch: true })).toBe(
      "Correo: escribe un correo válido.",
    );
    expect(issue({ label: "Monto", min: "1" }, { rangeUnderflow: true })).toBe(
      "Monto: el mínimo es 1.",
    );
  });

  it("limpia «(opcional)» de la etiqueta y no reporta campos válidos", () => {
    expect(issue({ label: "Foto (opcional):" }, { valueMissing: true })).toBe("Falta foto.");
    expect(issue({}, {})).toBeNull();
  });
});
