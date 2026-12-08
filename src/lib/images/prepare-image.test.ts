import { describe, expect, it } from "vitest";

import { MAX_PHOTO_BYTES, MAX_UPLOAD_BYTES, oversizeMessage } from "./prepare-image";

describe("oversizeMessage", () => {
  it("avisa el peso real cuando pasa de 5 MB", () => {
    expect(oversizeMessage(7.2 * 1024 * 1024)).toBe(
      "La foto pesa 7.2 MB y el máximo es 5 MB. Elige otra o tómala con menor resolución.",
    );
  });

  it("pide otra foto si no se pudo reducir por debajo del límite de envío", () => {
    expect(oversizeMessage(MAX_UPLOAD_BYTES + 1)).toMatch(/No pudimos reducir esta foto/);
    expect(oversizeMessage(MAX_PHOTO_BYTES)).toMatch(/No pudimos reducir esta foto/);
  });

  it("acepta fotos que ya caben", () => {
    expect(oversizeMessage(MAX_UPLOAD_BYTES)).toBeNull();
    expect(oversizeMessage(200 * 1024)).toBeNull();
  });
});
