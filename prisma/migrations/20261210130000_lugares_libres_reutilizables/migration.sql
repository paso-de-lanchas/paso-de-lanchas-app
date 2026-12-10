-- =============================================================================
-- Los lugares reutilizan el número libre más bajo entre abordajes activos
-- (status = 'BOARDED'). Los abordajes cancelados o reasignados conservan su
-- seat_number en el historial sin bloquear el número para nuevos pasajeros.
-- =============================================================================

DROP INDEX IF EXISTS "boardings_departure_id_seat_number_key";

CREATE UNIQUE INDEX "boardings_departure_id_seat_number_key"
  ON "boardings" ("departure_id", "seat_number")
  WHERE "status" = 'BOARDED';
