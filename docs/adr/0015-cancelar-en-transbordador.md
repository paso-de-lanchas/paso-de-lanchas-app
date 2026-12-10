# ADR 0015: Cancelar boletos de transbordador solo mientras aborda y sin reembolso

- **Fecha:** 2026-12-10
- **Estado:** Aceptada
- **Autores:** Omar (Product Owner + Arquitectura), con Claude y Antigravity

## Contexto

- La cancelación desde la app (ADR 0010) era solo para lancha; en transbordador se respondía «cancela en taquilla».
- En taquilla, `assessTicketOfficeCancellation` trataba todo como lancha: un boleto de transbordador se reembolsaba
  mientras abordaba y se podía cancelar sin reembolso con el abordaje cerrado.
- La cancelación del pasajero (`cancelPassengerTickets`) liberaba el lugar pero no el espacio del vehículo.

## Decisión

1. **Transbordador, en la app y en taquilla:** se cancela solo con la salida `BOARDING` y **nunca hay reembolso**
   (tampoco en efectivo): `refund_method = NONE`, `refunded_amount = 0` (ADR 0014). En cualquier otro estado se rechaza.
2. **Lancha sin cambios:** `QUEUED`/`BOARDING` con reembolso, `BOARDING_CLOSED` sin reembolso, iniciado no.
3. Una sola política (`passengerCancellationPolicy`) recibe el tipo real de la salida y la usa también la taquilla.
4. Cancelar libera el lugar y, si el boleto lleva vehículo, su espacio de vehículo, en la misma transacción. Se cancelan
   primero los boletos más baratos (acompañantes a pie antes que el vehículo).
5. Antes de confirmar se avisa: «En el transbordador no hay reembolso: perderás $X» (app) y «Sin devolución» (taquilla).

## Consecuencias

- El pasajero ya no tiene que ir a taquilla para cancelar en transbordador, pero no recupera su dinero.
- Los reportes cuentan estas cancelaciones en «Cancelados sin devolución», no como devoluciones.
