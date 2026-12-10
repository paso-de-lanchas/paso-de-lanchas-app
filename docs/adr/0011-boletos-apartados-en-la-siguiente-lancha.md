# ADR 0011: Boletos que no caben se cobran y se apartan en la siguiente lancha

- **Fecha:** 2026-12-09
- **Estado:** Aceptada
- **Autores:** Omar (Product Owner + Arquitectura), con Claude y Antigravity

## Contexto

Con el QR de varios boletos (ADR 0007) el contador de la taquilla se limitaba a los lugares libres de la lancha que
estaba abordando. Si el pasajero quería 3 boletos y solo quedaban 2, el grupo tenía que separarse o esperar sin un
lugar asegurado en la siguiente lancha.

## Decisión (solo Lancha y solo cobro con QR)

1. **Dónde se aparta.** El excedente se aparta solo en la **siguiente lancha en fila con llegada confirmada** del mismo
   muelle: la primera salida `QUEUED` de tipo `BOAT` con `arrival_confirmed_at` no nulo, por `queue_position`. Nunca en
   una lancha que aún viene cruzando ni en la segunda de la fila. Si no existe o no caben todos los boletos excedentes,
   no se ofrece. La regla pura vive en `src/domain/boarding/overflow-tickets.ts` (`splitTicketsAcrossDepartures`).
2. **Dos ventas en una sola transacción.**
   - La venta actual lleva al titular y a los acompañantes que caben en la lancha que está abordando.
   - La venta apartada (`QR_BALANCE`, mismo titular) lleva los excedentes como acompañantes con tarifa `GENERAL`,
     `ticket_code` propio y lugares consecutivos en la salida en fila.
   - Hay **dos cargos** al monedero (uno por venta, por la relación 1:1 `wallet_transactions.sale_id`). Antes de crear
     nada se verifica el saldo contra el total combinado, así que si algo falla no se cobra nada.
   - Orden de bloqueo: muelle → salida que aborda → salida en fila (`FOR UPDATE`). La ocupación de la salida en fila se
     actualiza con `updateMany` condicionado a que siga `QUEUED`, confirmada y con cupo.
   - Bitácora `QR_BOARDING_RESERVED_NEXT`.
3. **Reembolso si la lancha no sale.** Cancelar la salida apartada usa el flujo existente de reembolsos, que acredita al
   titular (`passenger_id ?? sale.passenger_id`). `cancelOtherActiveDeparturesForVessel` ahora también reembolsa los
   abordajes de las salidas que cancela de paso.
4. **El chofer no puede soltar una lancha con apartados.** Si su salida en fila tiene abordajes, se rechaza con
   `DEPARTURE_HAS_RESERVATIONS` cuando intenta declarar otro muelle, usar otra embarcación o dejar de usarla. Solo el
   administrador cancela esa salida, y al hacerlo se reembolsa a los pasajeros.
5. **Pasajero.**
   - «Tus viajes en curso» muestra el apartado como «Lugar apartado en {lancha} ({código})».
   - La confirmación del abordaje indica «+ N boleto(s) apartado(s) en {lancha}».
   - El apartado se puede cancelar desde la app **con reembolso**, porque esa lancha aún no aborda.

## Consecuencias

- Los grupos viajan juntos o con su lugar asegurado en la siguiente lancha, sin sobreventa en ninguna de las dos
  salidas.
- Una salida en fila puede tener pasajeros antes de abordar. Al ponerse a abordar, arranca con esos lugares ya ocupados.
- La confirmación del pasajero relaciona el apartado con el abordaje por muelle y cercanía de tiempo. No hay una llave
  explícita entre las dos ventas, salvo `originSaleId` en la bitácora.
