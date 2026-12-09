# ADR 0009: Reabrir el abordaje de una salida cerrada

- **Fecha:** 2026-12-09
- **Estado:** Aceptada
- **Autores:** Omar (Product Owner + Arquitectura), con Claude y Antigravity

## Contexto

Al cerrar el abordaje, la salida pasa a `BOARDING_CLOSED` y la siguiente embarcación de la fila del mismo muelle y tipo
pasa a `BOARDING` (`closeBoarding` → `startNextBoarding`). En operación real el administrador a veces cierra por
error, o llegan pasajeros cuando la lancha aún no zarpa y tiene lugares libres. La máquina de estados no permitía
volver atrás y el índice único `departures_one_boarding_per_dock_kind` solo admite una salida abordando por muelle y
tipo, así que la siguiente ya ocupaba el lugar.

## Decisión

1. **Nueva transición `BOARDING_CLOSED → BOARDING`** (`src/domain/departures/departure-state.ts`), solo mediante el caso
   de uso `reopenBoarding` (`src/application/departures/reopen-boarding.ts`). Aplica a Lancha y Transbordador.
2. **Condiciones** (regla pura `assessReopenBoarding` en `src/domain/departures/reopen-boarding.ts`): la salida está en
   `BOARDING_CLOSED` (si ya inició el viaje: `TRIP_ALREADY_STARTED`), no está llena (`occupiedSeats < passengerCapacity`,
   si no `DEPARTURE_FULL`), el muelle está en horario de servicio (`SERVICE_CLOSED`) y el administrador opera ese muelle
   y esa área (`DOCK_ACCESS_DENIED`, `OUT_OF_AREA`).
3. **Si otra salida del mismo muelle y tipo ya está abordando** (decisión del PO):
   - **sin pasajeros** (`occupied_seats = 0` y ningún abordaje `BOARDED`): regresa a la fila en la **posición 1**
     (conserva la llegada confirmada, borra su solicitud de salida) y las demás se recorren +1;
   - **con pasajeros**: se rechaza con `NEXT_BOARDING_HAS_PASSENGERS` y se explica cuál embarcación y cuántos pasajeros
     tiene; el administrador debe cerrar o cancelar ese abordaje primero.
4. Al reabrir se limpia `boarding_closed_at` y la **solicitud de salida del chofer** (`start_requested_at/by`): tendrá que
   volver a pedirla cuando la embarcación esté lista.
5. **Una sola transacción** (`PrismaDepartureRepository.reopenBoardingInTx`): `SELECT … FOR UPDATE` del muelle, de la
   salida y de la otra que aborda; degradación, renumeración, reapertura con control de `version` y bitácora con la
   misma transacción (`DEPARTURE_BOARDING_REOPENED` y `DEPARTURE_BOARDING_RETURNED_TO_QUEUE`).
6. **Interfaz:** en «Viajes del muelle» (`/admin/operacion`) se agregan «Reabrir abordaje» (azul, sin confirmación,
   solo en salidas cerradas con lugares) y «Cancelar» (salidas abordando o cerradas), que lleva al detalle
   `/admin/operacion/{id}?cancelar=1` con el panel de cancelación abierto y el foco en el motivo.

## Consecuencias

- El administrador corrige un cierre prematuro sin cancelar la salida ni reembolsar.
- No hay sobreventa: la reapertura no cambia el cupo y el abordaje sigue pasando por `boardWithQr` con su bloqueo.
- Nunca hay dos salidas abordando del mismo muelle y tipo: la otra se degrada en la misma transacción o se rechaza.
- La solicitud de asiento libre del chofer (Parte 3) reutilizará este caso de uso cuando el administrador la confirme.
