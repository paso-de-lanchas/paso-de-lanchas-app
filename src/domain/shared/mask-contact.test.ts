import { describe, expect, it } from "vitest";

import { csvCell, initialsOf, maskPhone } from "./mask-contact";

describe("maskPhone", () => {
  it("enmascara números de 10 dígitos conservando lada y últimos 4", () => {
    expect(maskPhone("2291234521")).toBe("229 •••• 4521");
    expect(maskPhone("921 555 0199")).toBe("921 •••• 0199");
  });

  it("devuelve null cuando no hay teléfono", () => {
    expect(maskPhone(null)).toBeNull();
    expect(maskPhone(undefined)).toBeNull();
    expect(maskPhone("")).toBeNull();
  });

  it("oculta completamente números muy cortos", () => {
    expect(maskPhone("12345")).toBe("••••");
  });
});

describe("initialsOf", () => {
  it("toma inicial del primer nombre y último apellido", () => {
    expect(initialsOf("Mariana López")).toBe("ML");
    expect(initialsOf("José Alberto Cruz Pérez")).toBe("JP");
  });

  it("maneja un solo nombre o texto vacío", () => {
    expect(initialsOf("Laura")).toBe("LA");
    expect(initialsOf("   ")).toBe("?");
  });
});

describe("csvCell", () => {
  it("escapa comas y comillas dobles", () => {
    expect(csvCell("Lancha 01, azul")).toBe('"Lancha 01, azul"');
    expect(csvCell('Lancha "Tonalá"')).toBe('"Lancha ""Tonalá"""');
  });

  it("neutraliza inyección de fórmulas en hojas de cálculo", () => {
    expect(csvCell("=SUM(A1:A5)")).toBe("'=SUM(A1:A5)");
    expect(csvCell("+1234")).toBe("'+1234");
    expect(csvCell("@cmd")).toBe("'@cmd");
  });

  it("convierte null y undefined a cadena vacía", () => {
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
  });
});
