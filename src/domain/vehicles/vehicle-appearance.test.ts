import { describe, expect, it } from "vitest";

import {
  canonicalColorOption,
  COLOR_OPTIONS,
  isColorOption,
  vehicleColorFromName,
  vehicleKindFromTypeName,
} from "./vehicle-appearance";

describe("vehicleKindFromTypeName", () => {
  it("reconoce los tipos de vehículo sin depender de acentos ni mayúsculas", () => {
    expect(vehicleKindFromTypeName("Automóvil")).toBe("CAR");
    expect(vehicleKindFromTypeName("automovil")).toBe("CAR");
    expect(vehicleKindFromTypeName("Camioneta")).toBe("PICKUP");
    expect(vehicleKindFromTypeName("CAMIONETA PICKUP")).toBe("PICKUP");
    expect(vehicleKindFromTypeName("Motocicleta")).toBe("MOTORCYCLE");
    expect(vehicleKindFromTypeName("moto")).toBe("MOTORCYCLE");
    expect(vehicleKindFromTypeName("Bicicleta")).toBe("BICYCLE");
    expect(vehicleKindFromTypeName("Bici eléctrica")).toBe("BICYCLE");
  });

  it("usa CAR como respaldo para tipos desconocidos o vacíos", () => {
    expect(vehicleKindFromTypeName("Otro")).toBe("CAR");
    expect(vehicleKindFromTypeName("   ")).toBe("CAR");
  });
});

describe("vehicleColorFromName", () => {
  it("mapea colores comunes en México ignorando mayúsculas, espacios y acentos", () => {
    expect(vehicleColorFromName("Blanco")).toEqual({ hex: "#F7F9FB", isLight: true });
    expect(vehicleColorFromName("  negro  ")).toEqual({ hex: "#1F2933", isLight: false });
    expect(vehicleColorFromName("Gris")).toEqual({ hex: "#7A8691", isLight: false });
    expect(vehicleColorFromName("Plateado")).toEqual({ hex: "#B9C2CA", isLight: true });
    expect(vehicleColorFromName("Rojo")).toEqual({ hex: "#C83E2B", isLight: false });
    expect(vehicleColorFromName("Azul")).toEqual({ hex: "#2563A6", isLight: false });
    expect(vehicleColorFromName("Verde")).toEqual({ hex: "#2E7D4F", isLight: false });
    expect(vehicleColorFromName("Amarillo")).toEqual({ hex: "#E5B422", isLight: true });
    expect(vehicleColorFromName("Naranja")).toEqual({ hex: "#DF6B27", isLight: false });
    expect(vehicleColorFromName("Café")).toEqual({ hex: "#6F4E37", isLight: false });
    expect(vehicleColorFromName("Marrón")).toEqual({ hex: "#6F4E37", isLight: false });
    expect(vehicleColorFromName("Beige")).toEqual({ hex: "#D6C5A7", isLight: true });
    expect(vehicleColorFromName("Dorado")).toEqual({ hex: "#C99A2E", isLight: true });
    expect(vehicleColorFromName("Morado")).toEqual({ hex: "#6D3B8E", isLight: false });
    expect(vehicleColorFromName("Rosa")).toEqual({ hex: "#D96B98", isLight: true });
  });

  it("prioriza tonos compuestos sobre el color base", () => {
    expect(vehicleColorFromName("Rojo vino")).toEqual({ hex: "#7A1E2E", isLight: false });
    expect(vehicleColorFromName("Guinda metálico")).toEqual({ hex: "#7A1E2E", isLight: false });
    expect(vehicleColorFromName("Azul marino")).toEqual({ hex: "#1B365D", isLight: false });
    expect(vehicleColorFromName("Azul cielo")).toEqual({ hex: "#5FA8D3", isLight: true });
    expect(vehicleColorFromName("Gris plata")).toEqual({ hex: "#B9C2CA", isLight: true });
  });

  it("devuelve null cuando el color no se reconoce o está vacío", () => {
    expect(vehicleColorFromName("")).toBeNull();
    expect(vehicleColorFromName("   ")).toBeNull();
    expect(vehicleColorFromName("tornasolado")).toBeNull();
    expect(vehicleColorFromName("cromo galáctico")).toBeNull();
  });
});

describe("COLOR_OPTIONS y canonicalColorOption", () => {
  it("cada opción de la lista tiene su tono en la paleta", () => {
    for (const option of COLOR_OPTIONS) {
      expect(vehicleColorFromName(option), option).not.toBeNull();
    }
  });

  it("lleva colores escritos antes a mano a la opción de la lista", () => {
    expect(canonicalColorOption("Blanco")).toBe("Blanco");
    expect(canonicalColorOption("blanca")).toBe("Blanco");
    expect(canonicalColorOption("Plateado")).toBe("Gris plata");
    expect(canonicalColorOption("guinda")).toBe("Rojo vino");
    expect(canonicalColorOption("cafe")).toBe("Café");
    expect(canonicalColorOption("tornasol")).toBe("");
    expect(canonicalColorOption(null)).toBe("");
  });

  it("isColorOption solo acepta nombres exactos de la lista", () => {
    expect(isColorOption("Azul marino")).toBe(true);
    expect(isColorOption("azul marino")).toBe(false);
    expect(isColorOption("<b>Rojo</b>")).toBe(false);
  });
});
