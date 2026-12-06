import { describe, expect, it, vi } from "vitest";

import type { DiscountRepository, PendingDiscountItem } from "./discount-repository";
import { classifyAdminDiscount, listAdminDiscounts } from "./list-admin-discounts";

const baseItem: PendingDiscountItem = {
  id: "req-1",
  userId: "user-1",
  discountType: "STUDENT",
  credentialPhotoPath: "credentials/test.jpg",
  status: "APPROVED",
  reviewedById: "admin-1",
  reviewedAt: new Date("2026-11-01T18:00:00.000Z"),
  rejectionReason: null,
  validUntil: new Date("2026-12-20T00:00:00.000Z"),
  createdAt: new Date("2026-10-30T18:00:00.000Z"),
  passengerName: "Ana López",
  passengerEmail: "ana@correo.com",
};

describe("listAdminDiscounts", () => {
  it("marca como por vencer los descuentos aprobados que vencen en 30 días o menos", () => {
    const now = new Date("2026-12-03T18:00:00.000Z");
    const classified = classifyAdminDiscount(baseItem, now);
    expect(classified.daysUntilExpiry).toBe(17);
    expect(classified.expiringSoon).toBe(true);
  });

  it("no marca por vencer los aprobados con más de 30 días o pendientes", () => {
    const now = new Date("2026-12-03T18:00:00.000Z");
    const far = classifyAdminDiscount(
      { ...baseItem, validUntil: new Date("2027-06-01T00:00:00.000Z") },
      now,
    );
    expect(far.expiringSoon).toBe(false);

    const pending = classifyAdminDiscount(
      { ...baseItem, status: "PENDING", validUntil: null },
      now,
    );
    expect(pending.daysUntilExpiry).toBeNull();
    expect(pending.expiringSoon).toBe(false);
  });

  it("expira vencidos antes de listar todos los descuentos para administración", async () => {
    const repo: DiscountRepository = {
      findLatestByUserId: vi.fn(),
      hasPendingByUserId: vi.fn(),
      findById: vi.fn(),
      listPending: vi.fn().mockResolvedValue([]),
      listAllForAdmin: vi.fn().mockResolvedValue([baseItem]),
      create: vi.fn(),
      approve: vi.fn(),
      reject: vi.fn(),
      markExpiredBefore: vi.fn().mockResolvedValue(1),
    };

    const result = await listAdminDiscounts(repo, new Date("2026-12-03T18:00:00.000Z"));
    expect(repo.markExpiredBefore).toHaveBeenCalledTimes(1);
    expect(repo.listAllForAdmin).toHaveBeenCalledTimes(1);
    expect(result).toHaveLength(1);
    expect(result[0].expiringSoon).toBe(true);
  });

  it("pasa el término de búsqueda normalizado al repositorio y filtra coincidencias por nombre o correo", async () => {
    const otherItem: PendingDiscountItem = {
      ...baseItem,
      id: "req-2",
      userId: "user-2",
      passengerName: "Carlos Méndez",
      passengerEmail: "carlos@correo.com",
    };
    const allItems = [baseItem, otherItem];

    const listAllForAdmin = vi.fn(async (options?: { search?: string }) => {
      if (!options?.search) return allItems;
      const needle = options.search.toLowerCase();
      return allItems.filter(
        (item) =>
          item.passengerName.toLowerCase().includes(needle) ||
          item.passengerEmail.toLowerCase().includes(needle),
      );
    });

    const repo: DiscountRepository = {
      findLatestByUserId: vi.fn(),
      hasPendingByUserId: vi.fn(),
      findById: vi.fn(),
      listPending: vi.fn().mockResolvedValue([]),
      listAllForAdmin,
      create: vi.fn(),
      approve: vi.fn(),
      reject: vi.fn(),
      markExpiredBefore: vi.fn().mockResolvedValue(0),
    };

    const byName = await listAdminDiscounts(repo, new Date("2026-12-03T18:00:00.000Z"), {
      search: "  Carlos  ",
    });
    expect(listAllForAdmin).toHaveBeenCalledWith({ search: "Carlos" });
    expect(byName).toHaveLength(1);
    expect(byName[0].passengerName).toBe("Carlos Méndez");

    const byShortInvalid = await listAdminDiscounts(repo, new Date("2026-12-03T18:00:00.000Z"), {
      search: "a",
    });
    expect(listAllForAdmin).toHaveBeenLastCalledWith(undefined);
    expect(byShortInvalid).toHaveLength(2);
  });
});
