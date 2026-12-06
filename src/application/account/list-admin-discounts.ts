import { getMexicoTodayUtcMidnight } from "@/domain/account/discount";
import { shortTextSchema } from "@/domain/shared/validators";

import type {
  DiscountRepository,
  ListAdminDiscountsOptions,
  PendingDiscountItem,
} from "./discount-repository";
import { expireDiscounts } from "./expire-discounts";

export const EXPIRING_SOON_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export const DISCOUNT_SEARCH_MIN_LENGTH = 2;
export const DISCOUNT_SEARCH_MAX_LENGTH = 80;

export const discountSearchSchema = shortTextSchema({
  min: DISCOUNT_SEARCH_MIN_LENGTH,
  max: DISCOUNT_SEARCH_MAX_LENGTH,
  requiredMessage: `Escribe al menos ${DISCOUNT_SEARCH_MIN_LENGTH} caracteres para buscar.`,
  tooLongMessage: `La búsqueda no puede exceder ${DISCOUNT_SEARCH_MAX_LENGTH} caracteres.`,
});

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
  options?: ListAdminDiscountsOptions,
): Promise<AdminDiscountListItem[]> {
  await expireDiscounts(repo, now);

  const rawSearch = options?.search?.trim();
  const parsedSearch = rawSearch ? discountSearchSchema.safeParse(rawSearch) : null;
  const normalizedSearch = parsedSearch?.success ? parsedSearch.data : undefined;

  let items: PendingDiscountItem[];
  if (repo.listAllForAdmin) {
    items = await repo.listAllForAdmin(normalizedSearch ? { search: normalizedSearch } : undefined);
  } else {
    const pending = await repo.listPending();
    if (normalizedSearch) {
      const needle = normalizedSearch.toLowerCase();
      items = pending.filter(
        (item) =>
          item.passengerName.toLowerCase().includes(needle) ||
          item.passengerEmail.toLowerCase().includes(needle),
      );
    } else {
      items = pending;
    }
  }

  return items.map((item) => classifyAdminDiscount(item, now));
}
