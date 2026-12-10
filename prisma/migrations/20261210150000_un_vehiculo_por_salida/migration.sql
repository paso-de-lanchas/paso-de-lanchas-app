-- Un vehículo solo puede ir una vez (boleto activo) en la misma salida.
CREATE UNIQUE INDEX "boardings_one_active_per_vehicle"
  ON "boardings" ("departure_id", "vehicle_id")
  WHERE "status" = 'BOARDED' AND "vehicle_id" IS NOT NULL;
