-- 1) Espacios compartidos de vehículos en el transbordador.
--    Autos y camionetas comparten el espacio grande (CAR); motos y bicicletas el chico (SMALL).
CREATE TYPE "vehicle_space" AS ENUM ('CAR', 'SMALL');

ALTER TABLE "vehicle_types" ADD COLUMN "space" "vehicle_space" NOT NULL DEFAULT 'CAR';
UPDATE "vehicle_types" SET "space" = 'SMALL'
  WHERE lower("name") IN ('motocicleta', 'bicicleta');

CREATE TABLE "vessel_vehicle_space_capacity" (
  "vessel_id" UUID NOT NULL,
  "space"     "vehicle_space" NOT NULL,
  "capacity"  INTEGER NOT NULL,
  CONSTRAINT "vessel_vehicle_space_capacity_pkey" PRIMARY KEY ("vessel_id", "space"),
  CONSTRAINT "vessel_vehicle_space_capacity_capacity_check" CHECK ("capacity" >= 0)
);
ALTER TABLE "vessel_vehicle_space_capacity"
  ADD CONSTRAINT "vessel_vehicle_space_capacity_vessel_id_fkey"
  FOREIGN KEY ("vessel_id") REFERENCES "vessels"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "departure_vehicle_space_capacity" (
  "departure_id" UUID NOT NULL,
  "space"        "vehicle_space" NOT NULL,
  "capacity"     INTEGER NOT NULL,
  "occupied"     INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "departure_vehicle_space_capacity_pkey" PRIMARY KEY ("departure_id", "space"),
  CONSTRAINT "departure_vehicle_space_capacity_occupied_check"
    CHECK ("occupied" >= 0 AND "occupied" <= "capacity")
);
ALTER TABLE "departure_vehicle_space_capacity"
  ADD CONSTRAINT "departure_vehicle_space_capacity_departure_id_fkey"
  FOREIGN KEY ("departure_id") REFERENCES "departures"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- La capacidad del espacio es la mayor de los tipos que lo comparten (antes eran 15 autos y
-- 15 camionetas por separado: ahora 15 entre los dos).
INSERT INTO "vessel_vehicle_space_capacity" ("vessel_id", "space", "capacity")
SELECT vvc."vessel_id", vt."space", MAX(vvc."capacity")
FROM "vessel_vehicle_capacity" vvc
JOIN "vehicle_types" vt ON vt."id" = vvc."vehicle_type_id"
GROUP BY vvc."vessel_id", vt."space";

-- En salidas ya creadas la ocupación se suma; si ya rebasaba el espacio compartido, la
-- capacidad de esa salida se ajusta a lo ocupado para no dejar a nadie fuera.
INSERT INTO "departure_vehicle_space_capacity" ("departure_id", "space", "capacity", "occupied")
SELECT dvc."departure_id", vt."space",
       GREATEST(MAX(dvc."capacity"), SUM(dvc."occupied"))::INTEGER,
       SUM(dvc."occupied")::INTEGER
FROM "departure_vehicle_capacity" dvc
JOIN "vehicle_types" vt ON vt."id" = dvc."vehicle_type_id"
GROUP BY dvc."departure_id", vt."space";

DROP TABLE "vessel_vehicle_capacity";
DROP TABLE "departure_vehicle_capacity";

-- 2) Embarcación en uso por el chofer.
ALTER TABLE "vessel_drivers" ADD COLUMN "active_since" TIMESTAMPTZ(6);

-- Un chofer usa una sola embarcación a la vez y una embarcación la usa un solo chofer.
CREATE UNIQUE INDEX "vessel_drivers_one_vessel_in_use_per_driver"
  ON "vessel_drivers" ("driver_id")
  WHERE "active_since" IS NOT NULL AND "unassigned_at" IS NULL;
CREATE UNIQUE INDEX "vessel_drivers_one_driver_per_vessel_in_use"
  ON "vessel_drivers" ("vessel_id")
  WHERE "active_since" IS NOT NULL AND "unassigned_at" IS NULL;

-- Las embarcaciones que hoy tienen una salida activa con chofer quedan "en uso" por ese chofer
-- para no interrumpir la operación: la salida más reciente de cada chofer y, si dos choferes
-- coinciden en la misma embarcación, la del más reciente.
WITH latest_per_driver AS (
  SELECT DISTINCT ON (d."driver_id") d."driver_id", d."vessel_id", d."created_at"
  FROM "departures" d
  WHERE d."driver_id" IS NOT NULL
    AND d."status" IN ('QUEUED', 'BOARDING', 'BOARDING_CLOSED', 'IN_TRANSIT')
  ORDER BY d."driver_id", d."created_at" DESC
), picked AS (
  SELECT DISTINCT ON (l."vessel_id") l."driver_id", l."vessel_id"
  FROM latest_per_driver l
  ORDER BY l."vessel_id", l."created_at" DESC
)
UPDATE "vessel_drivers" vd
SET "active_since" = now()
FROM picked
WHERE vd."driver_id" = picked."driver_id"
  AND vd."vessel_id" = picked."vessel_id"
  AND vd."unassigned_at" IS NULL;

-- 3) Recarga mínima de $1 (desde $1 se puede cruzar en el transbordador).
UPDATE "system_settings" SET "value" = '1'::jsonb, "updated_at" = now()
WHERE "key" = 'topup_min';
