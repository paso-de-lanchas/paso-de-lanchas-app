import { describe, expect, it } from "vitest";

import { deviceCookieOptions, sessionCookieOptions } from "./session-cookie";

describe("sessionCookieOptions", () => {
  const expiresAt = new Date("2026-12-31T00:00:00.000Z");

  it("genera una cookie persistente con expires para PASSENGER", () => {
    const opts = sessionCookieOptions(expiresAt, "PASSENGER");
    expect(opts).toMatchObject({
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      expires: expiresAt,
    });
  });

  it("genera una cookie de sesión del navegador (sin expires ni maxAge) para ADMIN, SUPERADMIN y DRIVER", () => {
    for (const role of ["ADMIN", "SUPERADMIN", "DRIVER"] as const) {
      const opts = sessionCookieOptions(expiresAt, role);
      expect(opts).toMatchObject({
        httpOnly: true,
        sameSite: "lax",
        path: "/",
      });
      expect("expires" in opts).toBe(false);
      expect("maxAge" in opts).toBe(false);
    }
  });

  it("conserva la cookie persistente de computadora autorizada", () => {
    const opts = deviceCookieOptions();
    expect(opts.maxAge).toBe(400 * 24 * 60 * 60);
    expect(opts.httpOnly).toBe(true);
  });
});
