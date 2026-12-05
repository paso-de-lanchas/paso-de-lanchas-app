import { describe, expect, it } from "vitest";

import { formatUnreadBadge } from "./notification-bell";

describe("formatUnreadBadge", () => {
  it("oculta la insignia cuando no hay notificaciones sin leer", () => {
    expect(formatUnreadBadge(0)).toBeNull();
    expect(formatUnreadBadge(-3)).toBeNull();
  });

  it("muestra el número exacto entre 1 y 9", () => {
    expect(formatUnreadBadge(1)).toBe("1");
    expect(formatUnreadBadge(9)).toBe("9");
  });

  it("muestra +9 a partir de 10", () => {
    expect(formatUnreadBadge(10)).toBe("+9");
    expect(formatUnreadBadge(42)).toBe("+9");
  });
});
