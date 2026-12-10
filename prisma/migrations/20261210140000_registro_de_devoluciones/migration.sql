-- =============================================================================
-- Registro de devoluciones en boardings (dinero congruente):
-- Cada boleto cancelado guarda cuándo, quién, cómo y cuánto se devolvió, y de
-- qué turno de caja salió el efectivo (si aplica).
-- =============================================================================

-- 1. Nuevo enum para el método de devolución de un boleto cancelado
CREATE TYPE "boarding_refund_method" AS ENUM ('BALANCE', 'CASH', 'NONE');

-- 2. Columnas nuevas en boardings (todas nulas mientras el boleto está BOARDED)
ALTER TABLE "boardings"
  ADD COLUMN "cancelled_at" TIMESTAMPTZ(6),
  ADD COLUMN "cancelled_by" UUID,
  ADD COLUMN "refund_method" "boarding_refund_method",
  ADD COLUMN "refunded_amount" DECIMAL(10, 2),
  ADD COLUMN "refund_cash_shift_id" UUID;

-- Llaves foráneas
ALTER TABLE "boardings"
  ADD CONSTRAINT "boardings_cancelled_by_fkey"
    FOREIGN KEY ("cancelled_by") REFERENCES "users"("id")
    ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "boardings_refund_cash_shift_id_fkey"
    FOREIGN KEY ("refund_cash_shift_id") REFERENCES "cash_shifts"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

-- Índices para reportes por fecha de devolución y corte de caja por turno
CREATE INDEX "boardings_cancelled_at_idx" ON "boardings"("cancelled_at");
CREATE INDEX "boardings_refund_cash_shift_id_idx" ON "boardings"("refund_cash_shift_id");

-- 3. Relleno del historial para abordajes ya CANCELLED (sin modificar audit_logs)
UPDATE "boardings" AS b
SET
  "cancelled_at" = COALESCE(
    (
      SELECT MIN(al."created_at")
      FROM "audit_logs" AS al
      WHERE al."entity" = 'boardings'
        AND al."entity_id" = b."id"::text
        AND al."action" IN (
          'BOARDING_CANCELLED',
          'BOARDING_CANCELLED_BY_PASSENGER',
          'CASH_REFUND_READY'
        )
    ),
    b."created_at"
  ),
  "cancelled_by" = (
    SELECT al."user_id"
    FROM "audit_logs" AS al
    WHERE al."entity" = 'boardings'
      AND al."entity_id" = b."id"::text
      AND al."action" IN (
        'BOARDING_CANCELLED',
        'BOARDING_CANCELLED_BY_PASSENGER',
        'CASH_REFUND_READY'
      )
    ORDER BY al."created_at" ASC
    LIMIT 1
  ),
  "refund_method" = CASE
    WHEN b."cancel_reason" = 'Cancelado por el pasajero desde la app (sin reembolso: abordaje cerrado)'
      THEN 'NONE'::"boarding_refund_method"
    WHEN s."payment_method" = 'CASH'
      THEN 'CASH'::"boarding_refund_method"
    ELSE 'BALANCE'::"boarding_refund_method"
  END,
  "refunded_amount" = CASE
    WHEN b."cancel_reason" = 'Cancelado por el pasajero desde la app (sin reembolso: abordaje cerrado)'
      THEN 0::DECIMAL(10, 2)
    ELSE b."amount_charged"
  END,
  "refund_cash_shift_id" = CASE
    WHEN b."cancel_reason" = 'Cancelado por el pasajero desde la app (sin reembolso: abordaje cerrado)'
      THEN NULL
    WHEN s."payment_method" = 'CASH'
      THEN s."cash_shift_id"
    ELSE NULL
  END
FROM "sales" AS s
WHERE b."sale_id" = s."id"
  AND b."status" = 'CANCELLED';

-- 4. Restricciones CHECK de integridad (los REASSIGNED conservan los cinco campos nulos)
ALTER TABLE "boardings"
  ADD CONSTRAINT "boardings_cancelled_refund_required"
    CHECK (
      "status" <> 'CANCELLED'
      OR (
        "cancelled_at" IS NOT NULL
        AND "refund_method" IS NOT NULL
        AND "refunded_amount" IS NOT NULL
      )
    ),
  ADD CONSTRAINT "boardings_boarded_no_refund_fields"
    CHECK (
      "status" <> 'BOARDED'
      OR (
        "cancelled_at" IS NULL
        AND "cancelled_by" IS NULL
        AND "refund_method" IS NULL
        AND "refunded_amount" IS NULL
        AND "refund_cash_shift_id" IS NULL
      )
    ),
  ADD CONSTRAINT "boardings_refunded_amount_range"
    CHECK (
      "refunded_amount" IS NULL
      OR ("refunded_amount" >= 0 AND "refunded_amount" <= "amount_charged")
    ),
  ADD CONSTRAINT "boardings_refund_none_zero"
    CHECK (
      "refund_method" IS NULL
      OR "refund_method" <> 'NONE'
      OR "refunded_amount" = 0
    ),
  ADD CONSTRAINT "boardings_refund_cash_shift_only_for_cash"
    CHECK (
      "refund_cash_shift_id" IS NULL
      OR "refund_method" = 'CASH'
    );
