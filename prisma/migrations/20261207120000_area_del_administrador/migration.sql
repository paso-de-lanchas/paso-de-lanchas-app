-- Área del administrador y de la computadora autorizada (null = General: opera lanchas y transbordador).
ALTER TABLE "users" ADD COLUMN "vessel_scope" "vessel_kind";
ALTER TABLE "authorized_devices" ADD COLUMN "vessel_scope" "vessel_kind";
