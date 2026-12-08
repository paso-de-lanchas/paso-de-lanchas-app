# ADR 0007: QR con varios boletos (hasta 5) y credencial física en taquilla

- **Fecha:** 2026-12-08
- **Estado:** Aceptada
- **Autores:** Omar (Product Owner + Arquitectura), con Antigravity

## Contexto

Con frecuencia un pasajero que tiene cuenta y saldo en la aplicación cruza acompañado de familiares o amigos que no tienen cuenta ni celular. Hasta ahora, el escaneo del QR en `/admin/taquilla` cobraba inmediatamente un solo boleto, obligando al administrador a cobrar a los acompañantes aparte en efectivo en la sección de taquilla sin celular.

Adicionalmente, en lancha existía el caso operativo en que un pasajero con cuenta activa no había tramitado o renovado aún su descuento de Estudiante o INAPAM dentro de la aplicación, pero presentaba su credencial física vigente en la ventanilla.

El Product Owner definió las reglas del flujo sin modificar el esquema de la base de datos ni el formato del QR dinámico TOTP (`PL1.<credencial>.<código6>[.V<vehículo>]`).

## Decisión

1. **Escaneo en dos pasos: vista previa sin cobro (`previewQrBoarding`) y confirmación (`boardWithQr`):**
   - `scanQrAction` ejecuta `previewQrBoarding`, que verifica el TOTP (dejando bitácora `BOARDING_QR_REJECTED` si es inválido) y lee sin bloqueo (`findBoardingDeparture`, sin `FOR UPDATE`) el saldo, la salida abordando, el vehículo, las tarifas vigentes y el límite `maxTickets = min(5, lugares libres)`.
   - El administrador ajusta el contador de boletos (`1` a `MAX_QR_TICKETS = 5`) y confirma con `confirmQrBoardingAction`, que ejecuta `boardWithQr` dentro de la misma transacción única con `SELECT … FOR UPDATE` y `retryConcurrentUpdate`.
   - Si la ventana TOTP vence entre el escaneo y la confirmación, se informa al administrador para volver a escanear el QR sin cobrar nada.

2. **Acompañantes con `passenger_id` nulo y `ticket_code` único en una sola venta y un solo cargo:**
   - Todos los boletos del escaneo se agrupan en **una sola fila** en `sales` (`channel = 'QR_BALANCE'`, `ticket_count = N`, `total_amount = total`) y **un solo cargo** `FARE_CHARGE` en el monedero del titular.
   - El boleto del titular conserva `passenger_id`, `vehicle_id`, `qr_credential_id` y `qr_time_step` (manteniendo el índice único `(qr_credential_id, qr_time_step)` para evitar cobro doble).
   - Los boletos de acompañantes (`2..N`) se crean en `boardings` con `passenger_id = NULL`, `vehicle_id = NULL`, sin datos de QR y con un `ticket_code` único generado con `TicketCodeGenerator` para entregar o imprimir en taquilla.
   - Esta decisión respeta el índice único parcial que impide dos abordajes activos del mismo `passenger_id` en la misma salida y evita requerir migraciones de esquema.
   - Los acompañantes pagan siempre tarifa normal (`GENERAL` en Lancha, `PEDESTRIAN` en Transbordador); el descuento y el espacio de vehículo aplican únicamente al boleto del titular.
   - En `/admin/operacion/[id]` y su CSV (`pasajeros.csv`), los abordajes con `passenger_id IS NULL` cuya venta tiene `passenger_id` se muestran como «Acompañante de {nombre del titular}» y se clasifican como pago con saldo (QR).

3. **Reembolso al titular al cancelar boletos de acompañante:**
   - Cada boleto sigue cancelándose de forma individual.
   - `lockBoardingForCancellation` resuelve el dueño del monedero mediante `COALESCE(b.passenger_id, s.passenger_id)` (y `listBoardingsForDeparture` hace lo mismo al cancelar una salida completa), de modo que cancelar un boleto de acompañante pagado con saldo acredita el reembolso al monedero del titular de la venta.

4. **Descuento por credencial física mostrada en taquilla:**
   - Solo disponible en **Lancha** (`BOAT`) y únicamente cuando el titular **no** tiene un descuento vigente aprobado en la app (si ya lo tiene, se aplica el de la app y la casilla no se muestra).
   - Validado en servidor con la regla pura `resolvePhysicalCredentialDiscount`: rechaza `FERRY` (`PHYSICAL_CREDENTIAL_NOT_ALLOWED`), aplica solo al boleto del titular y respeta la regla de un solo descuento por viaje en curso (`hasActiveDiscountedBoarding`, bloqueando la fila del pasajero con `FOR UPDATE`).
   - Queda registrado en `audit_logs` (`BOARDING_QR`, campo `physicalCredential`).

## Consecuencias

- **Positivas:**
  - Cero cambios de esquema ni migraciones; el QR sin conexión mantiene su formato intacto.
  - Cero sobreventa y cero cobro doble: la verificación de cupo para los `N` lugares y el cobro único ocurren dentro de la misma transacción bloqueada.
  - Los acompañantes tienen folio único verificable e imprimible, y el pasajero titular ve todos sus lugares y el total cobrado tanto en «¡Listo, abordaste!» como en su aviso de inicio.
- **Compensaciones:**
  - El escaneo en taquilla agrega una confirmación explícita (mitigado con `autoFocus` y confirmación con Enter en el botón «Cobrar N boletos», además de Esc para cancelar y retorno automático del foco al campo QR).
