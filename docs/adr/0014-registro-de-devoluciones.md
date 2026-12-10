# ADR 0014: Registro de devoluciones y cancelación en taquilla con las reglas de la app

- **Fecha:** 2026-12-10
- **Estado:** Aceptada
- **Autores:** Omar (Product Owner + Arquitectura), con Claude y Antigravity

## Contexto

- **Cambios de tarifa: ya estaba bien.** Cada boleto guarda lo cobrado (`boardings.amount_charged`) y la versión exacta
  de la tarifa (`fare_id`); las tarifas no se sobrescriben, se cierran con `valid_to`. Reportes y corte de caja suman
  `amount_charged`, así que subir la tarifa de $10 a $12 no cambia el historial.
- **Devoluciones: no eran congruentes.**
  1. Los reportes contaban como devolución **todo** boleto `CANCELLED`, también las cancelaciones **sin reembolso**
     del pasajero con el abordaje cerrado (ADR 0010).
  2. La devolución se fechaba con la fecha de la venta (`boardings.created_at`) y en el corte de caja se restaba del
     turno **que vendió**, aunque el efectivo lo entregara otro admin otro día.
  3. La devolución en efectivo solo quedaba en la bitácora (`CASH_REFUND_READY`).
- **Taquilla:** el admin siempre devolvía el dinero y no veía boletos de salidas con abordaje cerrado ni apartados.

## Decisión

1. **Registro en cada boleto cancelado** (migración `20261210140000_registro_de_devoluciones`): `cancelled_at`,
   `cancelled_by`, `refund_method` (`BALANCE` | `CASH` | `NONE`), `refunded_amount` y `refund_cash_shift_id`.
   `CHECK` en la base: un cancelado siempre lleva método, fecha y monto; un `BOARDED` no lleva ninguno; el monto va de
   0 a lo cobrado; `NONE` ⇒ 0; solo `CASH` lleva turno. Los `REASSIGNED` no llevan devolución.
2. **Una sola función escribe la cancelación** (`recordBoardingCancellation`,
   `src/infrastructure/boarding/record-boarding-cancellation.ts`) en la misma transacción, desde taquilla, la app del
   pasajero, salida cancelada, salir de la fila e incidentes.
3. **El efectivo sale de la caja de quien cancela:** turno abierto del admin (se abre si hace falta, con su computadora
   del muelle). Si cancela alguien sin caja (superadmin o el sistema), queda `CASH` sin turno: **pendiente de entregar**.
4. **Corte de caja:** efectivo esperado = recargas + ventas en efectivo del turno − devoluciones en efectivo hechas
   **en ese turno**.
5. **Reportes:** ingreso bruto (por fecha de venta), devoluciones a saldo y en efectivo (por fecha de devolución),
   pendientes de entregar, ingreso neto y «cancelados sin devolución» informativo; también en el CSV.
6. **Taquilla con las reglas de la app** (`assessTicketOfficeCancellation` sobre `passengerCancellationPolicy`):
   `BOARDING` o `QUEUED` (apartado) → con devolución; `BOARDING_CLOSED` → sin devolución; `IN_TRANSIT`/`FINISHED` → no
   se permite. Antes de confirmar se ve «Se devolverán $X en efectivo», «Se reembolsarán $X a su saldo» o «Sin
   devolución: el abordaje ya cerró», y el pasajero recibe la notificación correspondiente.
7. **Historial:** la migración rellena los cancelados existentes (fecha y autor de la bitácora de cancelación, si
   existe; `NONE` para el motivo «sin reembolso» del pasajero; efectivo al turno de la venta, como se registró entonces).

## Consecuencias

- El dinero de reportes, corte de caja e historial cuadra con lo que realmente entró y salió, sin importar cambios de
  tarifa.
- Cualquier código nuevo que cancele boletos debe usar `recordBoardingCancellation`; si no, la base lo rechaza.
- Las pruebas o scripts que crean boletos `CANCELLED` directamente deben llenar los campos de devolución.
