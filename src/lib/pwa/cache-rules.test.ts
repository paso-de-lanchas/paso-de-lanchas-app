import { describe, expect, it } from "vitest";

import { isCacheableAsset, isOfflineFallbackPage } from "./cache-rules";

const asset = (pathname: string, search = "", sameOrigin = true) =>
  isCacheableAsset({ pathname, search, sameOrigin });

describe("isCacheableAsset", () => {
  it("guarda solo archivos estáticos de la compilación y los íconos", () => {
    expect(asset("/_next/static/chunks/app.js")).toBe(true);
    expect(asset("/icons/icon-192.png")).toBe(true);
  });

  it.each([
    "/api/chofer/ubicacion",
    "/api/qr/credential",
    "/pasajero/saldo",
    "/admin/operacion",
    "/chofer",
    "/superadmin/bitacora",
    "/login",
    "/",
  ])("nunca guarda %s", (pathname) => {
    expect(asset(pathname)).toBe(false);
  });

  it("nunca guarda datos de React ni recursos de otro origen", () => {
    expect(asset("/pasajero/qr", "?_rsc=abc123")).toBe(false);
    expect(asset("/_next/static/chunks/app.js", "?_rsc=x")).toBe(false);
    expect(asset("/_next/static/chunks/app.js", "", false)).toBe(false);
  });
});

describe("isOfflineFallbackPage", () => {
  const page = (pathname: string, destination = "document") =>
    isOfflineFallbackPage({ pathname, destination });

  it("solo aplica a páginas del pasajero", () => {
    expect(page("/pasajero")).toBe(true);
    expect(page("/pasajero/saldo")).toBe(true);
    expect(page("/admin")).toBe(false);
    expect(page("/chofer")).toBe(false);
    expect(page("/superadmin")).toBe(false);
  });

  it("no aplica a recursos que no son páginas", () => {
    expect(page("/pasajero/saldo", "script")).toBe(false);
    expect(page("/pasajero/saldo", "image")).toBe(false);
  });
});
