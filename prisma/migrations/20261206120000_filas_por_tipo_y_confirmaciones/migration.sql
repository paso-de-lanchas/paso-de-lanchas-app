-- =============================================================================
-- Filas separadas por tipo (Lancha / Transbordador) y confirmaciones del admin
-- =============================================================================

-- 1. Agregar vessel_kind nullable, rellenar desde vessels y volver NOT NULL
ALTER TABLE "departures" ADD COLUMN "vessel_kind" "vessel_kind";

UPDATE "departures" d
SET "vessel_kind" = v."kind"
FROM "vessels" v
WHERE v."id" = d."vessel_id";

ALTER TABLE "departures" ALTER COLUMN "vessel_kind" SET NOT NULL;

-- 2. Agregar columnas de confirmación de llegada y solicitud de salida con sus FKs
ALTER TABLE "departures"
  ADD COLUMN "arrival_confirmed_at" TIMESTAMPTZ(6),
  ADD COLUMN "arrival_confirmed_by" UUID,
  ADD COLUMN "start_requested_at" TIMESTAMPTZ(6),
  ADD COLUMN "start_requested_by" UUID;

ALTER TABLE "departures"
  ADD CONSTRAINT "departures_arrival_confirmed_by_fkey"
  FOREIGN KEY ("arrival_confirmed_by") REFERENCES "users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "departures"
  ADD CONSTRAINT "departures_start_requested_by_fkey"
  FOREIGN KEY ("start_requested_by") REFERENCES "users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- 3. Las salidas ya activas quedan confirmadas para no romper la operación en curso
UPDATE "departures"
SET "arrival_confirmed_at" = "created_at"
WHERE "status" IN ('QUEUED', 'BOARDING', 'BOARDING_CLOSED', 'IN_TRANSIT')
  AND "arrival_confirmed_at" IS NULL;

-- 4. Índice único parcial de abordaje por muelle Y tipo de embarcación
DROP INDEX IF EXISTS "departures_one_boarding_per_dock";

CREATE UNIQUE INDEX "departures_one_boarding_per_dock_kind"
  ON "departures" ("origin_dock_id", "vessel_kind")
  WHERE "status" = 'BOARDING';

-- 5. Regla de integridad: no se puede abordar ni zarpar sin llegada confirmada
ALTER TABLE "departures"
  ADD CONSTRAINT "departures_confirmed_before_boarding"
  CHECK (
    "status" NOT IN ('BOARDING', 'BOARDING_CLOSED', 'IN_TRANSIT')
    OR "arrival_confirmed_at" IS NOT NULL
  );

-- 6. Índice compuesto nuevo para consultas por muelle, tipo, estado y posición
CREATE INDEX "departures_origin_dock_id_vessel_kind_status_queue_position_idx"
  ON "departures" ("origin_dock_id", "vessel_kind", "status", "queue_position");
