-- Tipos de vehículo que no llevan placas (Bicicleta) y placas opcionales para ellos.
ALTER TABLE "vehicle_types" ADD COLUMN "requires_plate" BOOLEAN NOT NULL DEFAULT true;
UPDATE "vehicle_types" SET "requires_plate" = false WHERE lower("name") = 'bicicleta';

ALTER TABLE "vehicles" ALTER COLUMN "plate" DROP NOT NULL;
-- El índice único parcial (owner_id, plate) ya ignora los NULL: varias bicicletas sin placas no chocan.
