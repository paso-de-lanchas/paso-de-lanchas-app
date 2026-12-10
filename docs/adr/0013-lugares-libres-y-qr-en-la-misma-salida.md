# ADR 0013: Lugares libres más bajos y QR otra vez en la misma salida

- **Fecha:** 2026-12-10
- **Estado:** Aceptada
- **Autores:** Omar (Product Owner + Arquitectura), con Claude y Antigravity

## Contexto

- **Números de lugar.** El lugar nuevo era `max(seat_number) + 1` de la salida, contando también los abordajes
  cancelados. Si una lancha de 40 llegaba a 40/40, alguien cancelaba y otro compraba ese lugar, el pasajero veía
  «lugar 41», también en el boleto impreso. La ocupación sí era correcta.
- **Una sola compra por salida.** Un pasajero que ya había comprado en una lancha no podía volver a pasar su QR en esa
  misma salida (`ALREADY_BOARDED`), aunque le quedaran boletos dentro del máximo de 5 o hubiera cancelado algunos.

## Decisión

### Números de lugar (Lancha y Transbordador, QR y efectivo)

1. El lugar nuevo es el **número libre más bajo** entre los abordajes activos (`status = 'BOARDED'`), con la función
   pura `lowestFreeSeats`. Los lugares de una misma compra pueden no ser consecutivos («lugares 4, 9 y 12»).
2. El índice único `boardings_departure_id_seat_number_key` pasa a ser parcial (`WHERE status = 'BOARDED'`), en la
   migración `20261210130000_lugares_libres_reutilizables`. El abordaje cancelado o reasignado conserva su número, su
   motivo y su reembolso en el historial. Los reportes cuentan abordajes, no números de lugar, así que no cambian.

### QR otra vez en la misma salida (solo Lancha)

1. Mientras la lancha está abordando, incluida la reabierta, el pasajero puede volver a pasar su QR. El límite es que
   sus boletos activos en esa salida, sumando todas sus ventas, no pasen de `MAX_QR_TICKETS` (5). Al llegar a 5 se
   rechaza con `TICKET_LIMIT_REACHED`.
2. **Quién es titular en la compra nueva:**
   - Si el pasajero ya tiene su propio lugar activo, los boletos nuevos son de acompañante (`GENERAL`, sin
     descuento). La credencial y el paso de tiempo del QR se guardan en el primer abordaje de la venta nueva, así que
     el QR sigue siendo de un solo uso.
   - Si canceló su propio lugar, la compra es normal: el primer boleto es el titular, con las reglas de descuento de
     siempre.
3. **Concurrencia.** El límite se revalida dentro de la transacción, con la salida y la fila del pasajero bloqueadas.
   Con los apartados (ADR 0011), el límite de 5 cuenta por cada salida.
4. **Lo que ve el pasajero.** Sus compras en la misma salida aparecen en una sola tarjeta. Al cancelar desde la app
   puede tocar boletos de cualquiera de esas compras, los más baratos primero, con el reembolso a cada venta.
5. **Transbordador:** sin cambios. Se sigue rechazando con `ALREADY_BOARDED`, por los vehículos y los espacios.

## Consecuencias

- El lugar nunca supera la capacidad de la embarcación y el historial se conserva.
- Volver a escanear el **mismo** código TOTP ahora responde «ya usado» (`QR_REJECTED`, `ALREADY_USED`, issue #39) en
  lugar de `ALREADY_BOARDED`.
