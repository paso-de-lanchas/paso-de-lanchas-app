import { describe, expect, it } from "vitest";

import { bodyStyleFor, listBrands, listModels } from "./vehicle-catalog";

describe("listBrands", () => {
  it("lista las marcas principales de automóviles en México", () => {
    const brands = listBrands("CAR");
    expect(brands).toContain("Nissan");
    expect(brands).toContain("Chevrolet");
    expect(brands).toContain("Volkswagen");
    expect(brands).toContain("Toyota");
    expect(brands).toContain("BYD");
    expect(brands).toContain("Chirey");
    expect(brands).toContain("Dodge/RAM");
    expect(brands).toContain("JAC");
  });

  it("lista marcas de camionetas/SUV/van para PICKUP", () => {
    const brands = listBrands("PICKUP");
    expect(brands).toContain("Nissan");
    expect(brands).toContain("Toyota");
    expect(brands).toContain("Ford");
    expect(brands).toContain("Dodge/RAM");
  });

  it("lista las marcas de motocicletas más comunes en México", () => {
    const brands = listBrands("MOTORCYCLE");
    expect(brands).toContain("Italika");
    expect(brands).toContain("Honda");
    expect(brands).toContain("Yamaha");
    expect(brands).toContain("Vento");
    expect(brands).toContain("Bajaj");
    expect(brands).toContain("TVS");
  });

  it("devuelve lista vacía para bicicletas genéricas", () => {
    expect(listBrands("BICYCLE")).toEqual([]);
  });
});

describe("listModels", () => {
  it("filtra modelos por marca ignorando mayúsculas, espacios y acentos", () => {
    expect(listModels("CAR", "nissan")).toEqual(
      expect.arrayContaining(["Versa", "Sentra", "March", "Kicks", "X-Trail", "NP300"]),
    );
    expect(listModels("MOTORCYCLE", "  ITALIKA ")).toEqual(
      expect.arrayContaining(["FT150", "DM150", "WS150", "150Z", "Vort-X 200", "DS150", "AT110"]),
    );
  });

  it("reconoce alias de marca como Dodge, RAM y VW", () => {
    expect(listModels("CAR", "Dodge")).toContain("Attitude");
    expect(listModels("PICKUP", "RAM")).toEqual(expect.arrayContaining(["700", "1500"]));
    expect(listModels("CAR", "VW")).toContain("Jetta");
  });

  it("para PICKUP devuelve solo camionetas, SUVs y vans de esa marca", () => {
    const nissanPickups = listModels("PICKUP", "Nissan");
    expect(nissanPickups).toEqual(expect.arrayContaining(["Kicks", "X-Trail", "NP300"]));
    expect(nissanPickups).not.toContain("Versa");
  });

  it("devuelve vacío para marcas desconocidas o bicicletas", () => {
    expect(listModels("CAR", "MarcaInventada")).toEqual([]);
    expect(listModels("CAR", "")).toEqual([]);
    expect(listModels("BICYCLE", "Benotto")).toEqual([]);
  });
});

describe("bodyStyleFor", () => {
  it("resuelve la carrocería exacta por marca y modelo (sin importar acentos, mayúsculas o guiones)", () => {
    expect(bodyStyleFor({ kind: "CAR", brand: "Nissan", model: "Versa" })).toBe("SEDAN");
    expect(bodyStyleFor({ kind: "CAR", brand: "nissan", model: "march" })).toBe("HATCHBACK");
    expect(bodyStyleFor({ kind: "CAR", brand: "Honda", model: "hrv" })).toBe("SUV");
    expect(bodyStyleFor({ kind: "CAR", brand: "Mazda", model: "cx5" })).toBe("SUV");
    expect(bodyStyleFor({ kind: "CAR", brand: "Toyota", model: "Hilux" })).toBe("PICKUP");
    expect(bodyStyleFor({ kind: "CAR", brand: "Toyota", model: "Avanza" })).toBe("VAN");
    expect(bodyStyleFor({ kind: "PICKUP", brand: "RAM", model: "1500" })).toBe("PICKUP");
  });

  it("resuelve los estilos de motocicleta (calle, motoneta, trabajo, doble propósito)", () => {
    expect(bodyStyleFor({ kind: "MOTORCYCLE", brand: "Italika", model: "FT150" })).toBe(
      "MOTO_WORK",
    );
    expect(bodyStyleFor({ kind: "MOTORCYCLE", brand: "Italika", model: "WS150" })).toBe(
      "MOTO_SCOOTER",
    );
    expect(bodyStyleFor({ kind: "MOTORCYCLE", brand: "Italika", model: "DM150" })).toBe(
      "MOTO_OFFROAD",
    );
    expect(bodyStyleFor({ kind: "MOTORCYCLE", brand: "Italika", model: "vortx 200" })).toBe(
      "MOTO_STREET",
    );
    expect(bodyStyleFor({ kind: "MOTORCYCLE", brand: "Yamaha", model: "NMAX" })).toBe(
      "MOTO_SCOOTER",
    );
  });

  it("devuelve el estilo por defecto del tipo cuando el modelo no está en catálogo o falta", () => {
    expect(bodyStyleFor({ kind: "CAR", brand: "Otra", model: "Desconocido" })).toBe("SEDAN");
    expect(bodyStyleFor({ kind: "PICKUP", brand: "Otra", model: "Desconocida" })).toBe("PICKUP");
    expect(bodyStyleFor({ kind: "MOTORCYCLE", brand: "Otra", model: "Custom" })).toBe(
      "MOTO_STREET",
    );
    expect(bodyStyleFor({ kind: "BICYCLE", brand: "Genérica", model: "Urbana" })).toBe("BICYCLE");
    expect(bodyStyleFor({ kind: "CAR", brand: null, model: null })).toBe("SEDAN");
  });
});

describe("catálogo y lista blanca de marca/modelo", () => {
  it("todas las marcas y modelos del catálogo pasan productNameSchema", async () => {
    const { productNameSchema } = await import("@/domain/shared/validators");
    const schema = productNameSchema({ max: 40 });
    for (const kind of ["CAR", "PICKUP", "MOTORCYCLE", "BICYCLE"] as const) {
      for (const brand of listBrands(kind)) {
        expect(schema.safeParse(brand).success, brand).toBe(true);
        for (const model of listModels(kind, brand)) {
          expect(schema.safeParse(model).success, `${brand} ${model}`).toBe(true);
        }
      }
    }
  });
});
