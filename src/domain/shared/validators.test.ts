import { describe, expect, it } from "vitest";

import {
  emailValidator,
  intRangeSchema,
  isoDateSchema,
  longTextSchema,
  mexicanPhoneSchema,
  optionalMexicanPhoneSchema,
  personNameSchema,
  pesoAmountSchema,
  plateValidator,
  sharedPasswordSchema,
  shortTextSchema,
  uuidSchema,
} from "./validators";

describe("shared domain validators", () => {
  describe("personNameSchema", () => {
    const schema = personNameSchema();

    it("acepta nombres con acentos, ñ, espacios, apóstrofo y guion", () => {
      expect(schema.parse("  María José O'Connor-Peña  ")).toBe("María José O'Connor-Peña");
      expect(schema.parse("Li")).toBe("Li");
    });

    it("rechaza nombres muy cortos, muy largos, con dígitos o etiquetas HTML", () => {
      expect(schema.safeParse("A").success).toBe(false);
      expect(schema.safeParse("A".repeat(81)).success).toBe(false);
      expect(schema.safeParse("Juan 123").success).toBe(false);
      expect(schema.safeParse("<b>Juan</b>").success).toBe(false);
      expect(schema.safeParse("---").success).toBe(false);
    });
  });

  describe("emailValidator", () => {
    const schema = emailValidator();

    it("normaliza a minúsculas y valida formato", () => {
      expect(schema.parse("  Ana.Lopez@Ejemplo.COM ")).toBe("ana.lopez@ejemplo.com");
    });

    it("rechaza correos inválidos o mayores a 254 caracteres", () => {
      expect(schema.safeParse("no-es-correo").success).toBe(false);
      expect(schema.safeParse(`${"a".repeat(245)}@ejemplo.com`).success).toBe(false);
    });
  });

  describe("mexicanPhoneSchema", () => {
    const required = mexicanPhoneSchema();
    const optional = optionalMexicanPhoneSchema();

    it("normaliza espacios, guiones, paréntesis y +52", () => {
      expect(required.parse("921 123-4567")).toBe("9211234567");
      expect(required.parse("+52 (921) 123-4567")).toBe("9211234567");
    });

    it("rechaza números con menos o más de 10 dígitos", () => {
      expect(required.safeParse("921123").success).toBe(false);
      expect(required.safeParse("92112345678").success).toBe(false);
    });

    it("permite vacío en la variante opcional", () => {
      expect(optional.parse("")).toBeNull();
      expect(optional.parse(null)).toBeNull();
      expect(optional.parse("921-123-4567")).toBe("9211234567");
      expect(optional.safeParse("123").success).toBe(false);
    });
  });

  describe("plateValidator", () => {
    const schema = plateValidator();

    it("normaliza a mayúsculas y permite letras, números y guion (3–10)", () => {
      expect(schema.parse(" ygb-123-a ")).toBe("YGB-123-A");
      expect(schema.parse("abc123")).toBe("ABC123");
    });

    it("rechaza caracteres especiales o longitudes fuera de rango", () => {
      expect(schema.safeParse("AB").success).toBe(false);
      expect(schema.safeParse("ABC12345678").success).toBe(false);
      expect(schema.safeParse("ABC$123").success).toBe(false);
      expect(schema.safeParse("---").success).toBe(false);
    });
  });

  describe("pesoAmountSchema", () => {
    const schema = pesoAmountSchema({ min: 10, max: 2000 });

    it("acepta enteros y hasta 2 decimales dentro del rango", () => {
      expect(schema.parse("50")).toBe(50);
      expect(schema.parse("50.5")).toBe(50.5);
      expect(schema.parse("125.75")).toBe(125.75);
      expect(schema.parse(100)).toBe(100);
    });

    it("rechaza más de 2 decimales, negativos o fuera de rango", () => {
      expect(schema.safeParse("50.123").success).toBe(false);
      expect(schema.safeParse("-10").success).toBe(false);
      expect(schema.safeParse("9.99").success).toBe(false);
      expect(schema.safeParse("2000.01").success).toBe(false);
      expect(schema.safeParse("abc").success).toBe(false);
    });
  });

  describe("shortTextSchema y longTextSchema", () => {
    const shortSchema = shortTextSchema({ min: 2, max: 60 });
    const longSchema = longTextSchema({ min: 5, max: 300 });

    it("acepta texto normal incluyendo comparaciones como < 30 min", () => {
      expect(shortSchema.parse("  Taquilla Norte #1  ")).toBe("Taquilla Norte #1");
      expect(
        longSchema.parse("Servicio suspendido por viento > 40 km/h.\nAviso oficial."),
      ).toContain("Aviso oficial.");
    });

    it("rechaza etiquetas HTML y caracteres de control", () => {
      expect(shortSchema.safeParse("<script>alert(1)</script>").success).toBe(false);
      expect(shortSchema.safeParse("Caja\n1").success).toBe(false);
      expect(shortSchema.safeParse("Caja\u00001").success).toBe(false);
      expect(longSchema.safeParse("Hola <img src=x onerror=alert(1)>").success).toBe(false);
      expect(longSchema.safeParse("Texto con nulo \u0000 aquí").success).toBe(false);
    });
  });

  describe("isoDateSchema, uuidSchema, intRangeSchema y sharedPasswordSchema", () => {
    it("valida fechas reales YYYY-MM-DD", () => {
      const schema = isoDateSchema();
      expect(schema.parse("2026-12-04")).toBe("2026-12-04");
      expect(schema.safeParse("2026-02-30").success).toBe(false);
      expect(schema.safeParse("04/12/2026").success).toBe(false);
    });

    it("valida UUIDs", () => {
      const schema = uuidSchema();
      expect(schema.parse("550e8400-e29b-41d4-a716-446655440000")).toBe(
        "550e8400-e29b-41d4-a716-446655440000",
      );
      expect(schema.safeParse("no-es-uuid").success).toBe(false);
    });

    it("valida enteros con rango", () => {
      const schema = intRangeSchema({ min: 1, max: 10 });
      expect(schema.parse("5")).toBe(5);
      expect(schema.parse(1)).toBe(1);
      expect(schema.safeParse("0").success).toBe(false);
      expect(schema.safeParse("11").success).toBe(false);
      expect(schema.safeParse("2.5").success).toBe(false);
      expect(schema.safeParse("").success).toBe(false);
    });

    it("aplica la política de contraseñas existente", () => {
      expect(sharedPasswordSchema.safeParse("Segura123").success).toBe(true);
      expect(sharedPasswordSchema.safeParse("corta1").success).toBe(false);
      expect(sharedPasswordSchema.safeParse("sinnumeros").success).toBe(false);
    });
  });
});
