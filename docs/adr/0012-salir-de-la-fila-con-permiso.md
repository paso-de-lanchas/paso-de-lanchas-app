# ADR 0012: El chofer sale de la fila solo con permiso del administrador

- **Fecha:** 2026-12-10
- **Estado:** Aceptada
- **Autores:** Omar (Product Owner + Arquitectura), con Claude y Antigravity

## Contexto

Con ADR 0003 y 0005, un chofer formado en la fila podía dejar de usar su embarcación, tomar otra o declarar otro muelle
en cualquier momento, y eso cancelaba su lugar en la fila. El administrador ya había confirmado su llegada y contaba
con esa lancha. Además, desde ADR 0011 esa lancha puede tener lugares apartados.

## Decisión

1. **Cuándo aplica.** Si la salida del chofer está `QUEUED` y el admin ya confirmó su llegada
   (`arrival_confirmed_at` no nulo), el servidor rechaza con `QUEUE_EXIT_REQUIRED` estas acciones:
   - dejar de usar la embarcación;
   - usar otra embarcación;
   - declarar otro muelle.

   Si la llegada aún no está confirmada, todo sigue como antes.
2. **Solicitud.** El chofer ve «Solicitar salir de la fila» (`requestQueueExit`) y puede cancelar su solicitud.
   - Se guarda en `departures.queue_exit_requested_at/by` (migración `20261210120000_solicitud_salir_de_fila`).
   - Calca el patrón del aviso de asiento libre (ADR 0010).
3. **Respuesta del administrador.** El admin del muelle de origen y de su área ve la solicitud en «Por confirmar» y en
   sus notificaciones de operación.
   - **Confirmar** (`confirmQueueExit`) hace todo en una transacción con bloqueo del muelle y de la salida y control de
     `version`: cancela la salida con el motivo «El chofer salió de la fila», reembolsa los apartados con el flujo de
     cancelación de salidas y renumera la fila.
   - **Rechazar** (`rejectQueueExit`) pide un motivo, que el chofer ve.
   - Bitácora: `QUEUE_EXIT_REQUESTED`, `QUEUE_EXIT_REQUEST_CANCELLED`, `QUEUE_EXIT_CONFIRMED` y `QUEUE_EXIT_REJECTED`.
4. **Después de confirmar,** el chofer vuelve a elegir muelle o dejar de usar la embarcación.

## Consecuencias

- La fila que el admin confirmó ya no cambia sin que él lo sepa, y los pasajeros con lugar apartado reciben su
  reembolso si la lancha se retira.
- En una lancha con apartados, el chofer ahora ve `QUEUE_EXIT_REQUIRED` en lugar de `DEPARTURE_HAS_RESERVATIONS`, porque
  esa lancha siempre tiene la llegada confirmada. Las dos reglas siguen vigentes.
