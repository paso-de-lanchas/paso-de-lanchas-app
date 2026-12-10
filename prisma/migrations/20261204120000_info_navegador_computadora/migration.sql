-- Agrega un resumen seguro del navegador/sistema (sin User-Agent completo ni datos sensibles)
-- cuando una computadora nueva solicita autorización.
ALTER TABLE "authorized_devices" ADD COLUMN "client_info" VARCHAR(80);
