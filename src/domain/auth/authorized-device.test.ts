import { describe, expect, it } from "vitest";

import {
  canApproveDevice,
  canRevokeDevice,
  checkDevice,
  isValidDeviceDock,
  requiresAuthorizedDevice,
  summarizeUserAgent,
} from "./authorized-device";

const admin = { role: "ADMIN" as const, dockId: "coa" };
const superadmin = { role: "SUPERADMIN" as const, dockId: null };

describe("computadoras autorizadas", () => {
  it("solo las exige al administrador y al superadministrador", () => {
    expect(requiresAuthorizedDevice("PASSENGER")).toBe(false);
    expect(requiresAuthorizedDevice("DRIVER")).toBe(false);
    expect(checkDevice({ role: "DRIVER", dockId: null }, null)).toBe("ALLOWED");
  });

  it("rechaza computadoras desconocidas, pendientes o revocadas", () => {
    expect(checkDevice(admin, null)).toBe("UNKNOWN");
    expect(checkDevice(admin, { status: "PENDING", dockId: "coa" })).toBe("PENDING");
    expect(checkDevice(admin, { status: "REVOKED", dockId: "coa" })).toBe("REVOKED");
  });

  it("el administrador solo entra desde una computadora de su muelle", () => {
    expect(checkDevice(admin, { status: "APPROVED", dockId: "coa" })).toBe("ALLOWED");
    expect(checkDevice(admin, { status: "APPROVED", dockId: "val" })).toBe("WRONG_DOCK");
    expect(checkDevice(admin, { status: "APPROVED", dockId: null })).toBe("WRONG_DOCK");
  });

  it("el administrador solo entra desde una computadora de un área compatible", () => {
    const boatAdmin = { ...admin, vesselScope: "BOAT" as const };
    const ferryAdmin = { ...admin, vesselScope: "FERRY" as const };
    const generalAdmin = { ...admin, vesselScope: null };

    expect(checkDevice(boatAdmin, { status: "APPROVED", dockId: "coa", vesselScope: "BOAT" })).toBe(
      "ALLOWED",
    );
    expect(checkDevice(boatAdmin, { status: "APPROVED", dockId: "coa", vesselScope: null })).toBe(
      "ALLOWED",
    );
    expect(
      checkDevice(generalAdmin, { status: "APPROVED", dockId: "coa", vesselScope: "FERRY" }),
    ).toBe("ALLOWED");
    expect(
      checkDevice(boatAdmin, { status: "APPROVED", dockId: "coa", vesselScope: "FERRY" }),
    ).toBe("WRONG_AREA");
    expect(
      checkDevice(ferryAdmin, { status: "APPROVED", dockId: "coa", vesselScope: "BOAT" }),
    ).toBe("WRONG_AREA");
  });

  it("el superadministrador entra desde cualquier computadora aprobada", () => {
    expect(
      checkDevice(superadmin, { status: "APPROVED", dockId: "val", vesselScope: "BOAT" }),
    ).toBe("ALLOWED");
    expect(checkDevice(superadmin, { status: "APPROVED", dockId: null, vesselScope: null })).toBe(
      "ALLOWED",
    );
  });
});

describe("aprobar y revocar computadoras (RF-121)", () => {
  it("solo aprueba pendientes y revoca pendientes o aprobadas", () => {
    expect(canApproveDevice("PENDING")).toBe(true);
    expect(canApproveDevice("APPROVED")).toBe(false);
    expect(canApproveDevice("REVOKED")).toBe(false);
    expect(canRevokeDevice("PENDING")).toBe(true);
    expect(canRevokeDevice("APPROVED")).toBe(true);
    expect(canRevokeDevice("REVOKED")).toBe(false);
  });

  it("la computadora de un administrador debe ser de su muelle; la del superadmin, de cualquiera u oficina", () => {
    expect(isValidDeviceDock(admin, null)).toBe(false);
    expect(isValidDeviceDock(admin, "val")).toBe(false);
    expect(isValidDeviceDock(admin, "coa")).toBe(true);
    // Lo que se aprueba es lo mismo que el login acepta después.
    expect(checkDevice(admin, { status: "APPROVED", dockId: "coa" })).toBe("ALLOWED");
    expect(isValidDeviceDock(superadmin, null)).toBe(true);
    expect(isValidDeviceDock(superadmin, "coa")).toBe(true);
  });

  it("resume el User-Agent en navegador y sistema sin guardar datos sensibles", () => {
    expect(
      summarizeUserAgent(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36",
      ),
    ).toBe("Chrome en Windows");
    expect(
      summarizeUserAgent(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36 Edg/130.0",
      ),
    ).toBe("Edge en Windows");
    expect(summarizeUserAgent("Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Safari/605.1.15")).toBe(
      "Safari en macOS",
    );
    expect(
      summarizeUserAgent("Mozilla/5.0 (X11; Linux x86_64; rv:130.0) Gecko/20100101 Firefox/130.0"),
    ).toBe("Firefox en Linux");
    expect(summarizeUserAgent(null)).toBeNull();
    expect(summarizeUserAgent("   ")).toBeNull();
  });
});
