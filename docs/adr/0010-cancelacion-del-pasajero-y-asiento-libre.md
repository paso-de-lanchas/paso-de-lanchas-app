# ADR 0010: El pasajero cancela sus boletos, «asiento libre» del chofer y varios viajes activos

- **Fecha:** 2026-12-09
- **Estado:** Aceptada
- **Autores:** Omar (Product Owner + Arquitectura), con Claude y Antigravity

## Contexto

En producción, los pasajeros no podían cancelar un boleto comprado con QR sin ir a la taquilla. Si la lancha ya había
cerrado el abordaje y alguien se bajaba, el lugar se perdía. Además, la pantalla del pasajero solo mostraba su último
abordaje: si un amigo usaba la misma cuenta en otra lancha, el pasajero no podía ver ambos viajes ni volver a mostrar su
QR después de la confirmación sin recargar la página.

## Decisión (solo Lancha; el transbordador no cambia)

1. **Cancelación desde la app** (`cancelMyTickets`, reglas puras en `src/domain/boarding/passenger-cancellation.ts`):
   - Aplica a ventas `QR_BALANCE` del propio pasajero, incluidos los boletos de acompañantes de esa venta (ADR 0007).
   - Con la salida **abordando**, el pasajero elige cuántos boletos cancelar y se le **reembolsa a su saldo** en un solo
     abono `REFUND`.
   - Con el abordaje **cerrado** también puede cancelar, pero **sin reembolso**.
   - Una vez iniciado el viaje no se puede cancelar.
   - Siempre se cancelan **primero los boletos más baratos** (los de descuento); a igual precio, el lugar más alto.
   - Todo ocurre en una transacción (`FOR UPDATE OF d, b, s`): se cancelan los abordajes, se liberan los lugares, se
     abona el reembolso y se escriben la bitácora (`BOARDING_CANCELLED_BY_PASSENGER`, `WALLET_BOARDING_REFUND`) y la
     notificación `PASSENGER_TICKETS_CANCELLED`, con push enviado con `after()`.
2. **«Asiento libre» del chofer:** con su salida en `BOARDING_CLOSED` y lugares libres, el chofer avisa (`requestSeatRelease`)
   o retira su aviso. Para eso se agregan las columnas `departures.seat_release_requested_at/by` (migración
   `20261209130000_asiento_libre_del_chofer`). **El administrador del muelle confirma** (`respondSeatRelease`, que
   reutiliza `reopenBoardingInTx` del ADR 0009 con sus mismas reglas) o rechaza con motivo; el chofer ve el motivo en su
   pantalla. Al reabrir, iniciar el viaje o cancelar la salida, la solicitud se limpia. Los avisos pendientes aparecen
   en «Por confirmar» y en las notificaciones del administrador. Bitácora: `SEAT_RELEASE_REQUESTED`,
   `SEAT_RELEASE_REQUEST_CANCELLED`, `SEAT_RELEASE_CONFIRMED` y `SEAT_RELEASE_REJECTED`.
3. **Varios viajes activos:** el servidor ya permitía abordar en salidas distintas. Solo se impide un segundo abordaje en
   la misma salida (`ALREADY_BOARDED`) y el descuento nunca se aplica a dos abordajes a la vez
   (`resolveDiscountForBoarding`). Se agrega `findActivePassengerTrips` (un viaje por venta). `GET /api/pasajero/abordaje`
   devuelve `trips` además de `boarding`. El inicio muestra «Tus viajes en curso» y la confirmación «¡Listo, abordaste!»
   ofrece «Mostrar mi QR otra vez» y «Cancelar boletos».

## Consecuencias

- Se recuperan lugares sin intervención de la taquilla, y sin perder el control: la reapertura siempre la confirma el
  administrador.
- Cancelar con el abordaje cerrado no reembolsa. Así se evita usar la cancelación tardía como forma de reservar sin pagar.
- Liberar lugares nunca permite sobreventa: el siguiente abordaje sigue pasando por `boardWithQr` con su bloqueo y control
  de cupo.
