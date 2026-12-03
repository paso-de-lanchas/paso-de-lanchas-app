import { getMexicoTodayUtcMidnight } from "@/domain/account/discount";

import type { DiscountRepository, PendingDiscountItem } from "./discount-repository";
import { expireDiscounts } from "./expire-discounts";

export const EXPIRING_SOON_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface AdminDiscountListItem extends PendingDiscountItem {
  daysUntilExpiry: number | null;
  expiringSoon: boolean;
}

export function classifyAdminDiscount(
  item: PendingDiscountItem,
  now: Date = new Date(),
): AdminDiscountListItem {
  if (item.status !== "APPROVED" || !item.validUntil) {
    return { ...item, daysUntilExpiry: null, expiringSoon: false };
  }
  const todayUtc = getMexicoTodayUtcMidnight(now);
  const diffMs = item.validUntil.getTime() - todayUtc.getTime();
  const daysUntilExpiry = Math.ceil(diffMs / DAY_MS);
  return {
    ...item,
    daysUntilExpiry,
    expiringSoon: daysUntilExpiry >= 0 && daysUntilExpiry <= EXPIRING_SOON_DAYS,
  };
}

export async function listAdminDiscounts(
  repo: DiscountRepository,
  now: Date = new Date(),
): Promise<AdminDiscountListItem[]> {
  await expireDiscounts(repo, now);
  const items = repo.listAllForAdmin ? await repo.listAllForAdmin() : await repo.listPending();
  return items.map((item) => classifyAdminDiscount(item, now));
}
