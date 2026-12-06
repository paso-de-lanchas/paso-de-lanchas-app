import { describe, expect, it } from "vitest";

import { isOfflineKey, snapshotKey } from "./offline-storage";

describe("offline-storage", () => {
  it("identifica las claves que se borran al cerrar sesión", () => {
    expect(isOfflineKey("qr:user-1")).toBe(true);
    expect(isOfflineKey(snapshotKey("user-1", "balance"))).toBe(true);
    expect(isOfflineKey("offline:lastUser")).toBe(true);
    expect(isOfflineKey("otra-cosa")).toBe(false);
    expect(isOfflineKey(42)).toBe(false);
  });

  it("separa las fotos por usuario", () => {
    expect(snapshotKey("a", "balance")).not.toBe(snapshotKey("b", "balance"));
  });
});
