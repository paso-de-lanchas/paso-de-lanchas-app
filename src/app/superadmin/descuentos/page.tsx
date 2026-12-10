import type { Metadata } from "next";

import { DiscountReviewView } from "@/components/discounts/discount-review-view";

export const metadata: Metadata = { title: "Descuentos | Superadministrador" };

export default function SuperadminDiscountsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  return (
    <DiscountReviewView
      role="SUPERADMIN"
      basePath="/superadmin/descuentos"
      searchParams={searchParams}
    />
  );
}
