# ADR 0016: Volver a pasar el QR en el transbordador con otro vehículo

- **Fecha:** 2026-12-10
- **Estado:** Aceptada
- **Autores:** Omar (Product Owner + Arquitectura), con Claude y Antigravity

## Contexto

- En lancha el pasajero ya podía volver a pasar su QR en la salida que aborda hasta tener 5 boletos activos (ADR 0013).
- En transbordador solo se permitía un escaneo por salida (`ALREADY_BOARDED`): no podía subir un segundo vehículo
  suyo ni más acompañantes después.
- La base solo permite **un boleto a nombre del pasajero por salida** (`boardings_one_active_per_passenger`).

## Decisión

1. **Mismo límite que lancha:** hasta 5 boletos activos por pasajero por salida (`MAX_QR_TICKETS`), contando su
   boleto, vehículos extra y acompañantes (`TICKET_LIMIT_REACHED`, «en este transbordador»).
2. **Vehículo extra:** si el pasajero ya tiene su lugar, el nuevo escaneo con vehículo crea un boleto sin
   `passenger_id` (como los acompañantes, con `ticket_code` propio y cobrado al titular por la venta) pero **con
   `vehicle_id`**: ocupa 1 lugar (su conductor), 1 espacio de vehículo de su tipo y paga la tarifa de ese vehículo.
   Los demás boletos de esa compra son acompañantes a pie (`PEDESTRIAN`). A pie, todos son acompañantes.
3. **Cada vehículo una vez por salida:** se valida antes de cobrar (`VEHICLE_ALREADY_BOARDED`; en la elección de
   vehículo solo se ofrecen los que no van) y la base lo garantiza con el índice único parcial
   `boardings_one_active_per_vehicle` (`departure_id, vehicle_id` con `status = 'BOARDED'`), migración
   `20261210150000_un_vehiculo_por_salida`.
4. Taquilla: la vista previa muestra «Vehículo extra · {tipo} {placas}» y «Incluye el lugar del conductor y 1 espacio
   de …»; el boleto impreso dice «Vehículo · {placas}».
5. Abordar otro transbordador mientras el primero va en camino ya estaba permitido (los boletos se cuentan por
   salida); se agrega una prueba de integración que lo asegura.
6. Lancha sin cambios.

## Consecuencias

- La cancelación (ADR 0015) y los reportes funcionan sin cambios: el espacio del vehículo se libera leyendo la tarifa
  del boleto y el titular sale de la venta.
- Un mismo vehículo no puede ir dos veces en la misma salida, pero sí en salidas distintas (no se bloquea entre
  salidas).
