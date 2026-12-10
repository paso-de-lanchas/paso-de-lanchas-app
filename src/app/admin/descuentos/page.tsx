import type { Metadata } from "next";

import { DiscountReviewView } from "@/components/discounts/discount-review-view";

export const metadata: Metadata = { title: "Descuentos | Administrador" };

export default function AdminDiscountsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  return (
    <DiscountReviewView role="ADMIN" basePath="/admin/descuentos" searchParams={searchParams} />
  );
}
