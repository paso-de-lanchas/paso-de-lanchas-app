# ADR 0003: Filas separadas por tipo de embarcación y confirmaciones del administrador

- **Fecha:** 2026-12-06
- **Estado:** Aceptada
- **Autores:** Omar (Product Owner + Arquitectura), con Claude y Antigravity

## Contexto

Durante la operación en pruebas y la revisión del Product Owner surgieron tres problemas de negocio:

1. **Autonomía sin control del chofer y respeto al horario:** el chofer no podía declarar en qué muelle estaba hasta que un administrador lo formaba manualmente por primera vez; después, el sistema le permitía iniciar viajes de punta a punta aunque el muelle estuviera fuera de horario o suspendido.
2. **Una sola fila compartida entre lanchas y transbordadores:** la restricción anterior `departures_one_boarding_per_dock` permitía una sola salida en estado `BOARDING` por muelle, impidiendo que una lancha y un transbordador abordaran al mismo tiempo en el mismo muelle.
3. **Cobro de QR con vehículo en lancha:** en `/admin/taquilla` no existía un selector explícito entre Lancha y Transbordador y era posible escanear un QR con vehículo (`.V<uuid>`) cuando se atendía una lancha.

## Decisión

1. **Filas y abordajes independientes por `(origin_dock_id, vessel_kind)`:**
   - Se agrega `departures.vessel_kind` (copia congelada del tipo de la embarcación `BOAT` o `FERRY`) y un índice compuesto `(origin_dock_id, vessel_kind, status, queue_position)`.
   - Se reemplaza el índice único parcial `departures_one_boarding_per_dock` por `departures_one_boarding_per_dock_kind` sobre `(origin_dock_id, vessel_kind) WHERE status = 'BOARDING'`.
   - Toda la gestión de fila (`pickNextInQueue`, `enqueueDeparture`, `startNextBoarding`, `closeBoarding`, `cancelDeparture`, `reorderQueue` y la promoción automática al llenarse en `occupySeat`) opera de manera independiente por muelle y tipo.

2. **Declaración de muelle por el chofer + confirmación obligatoria de llegada:**
   - El chofer puede declarar en qué muelle está (`declareDriverDock`) incluso fuera de horario, creando una salida `QUEUED` sin confirmar (`arrival_confirmed_at = NULL`).
   - Si estaba en fila en el otro muelle ("vuelta vacía"), su lugar anterior se cancela (`El chofer cambió de muelle`), se reordena esa fila y queda "Por confirmar llegada" en el nuevo muelle sin registrar un cruce ni aparecer en el mapa.
   - La salida de regreso creada al terminar un viaje (`createReturnDeparture`) también nace `QUEUED` sin confirmar y ya no pasa automáticamente a `BOARDING`.
   - Se agrega la restricción SQL `departures_confirmed_before_boarding` (`CHECK (status NOT IN ('BOARDING','BOARDING_CLOSED','IN_TRANSIT') OR arrival_confirmed_at IS NOT NULL)`) para garantizar en base de datos que ninguna embarcación aborde ni zarpe sin confirmación física del administrador.
   - El administrador del muelle de origen confirma (`confirmArrival`, abriendo abordaje si no hay otra unidad de ese tipo abordando) o rechaza con motivo (`rejectArrival`). Si el administrador forma una embarcación a mano (`enqueueDeparture`), queda confirmada al instante por él mismo.

3. **Inicio de viaje en dos pasos (solicitud del chofer + confirmación del admin) y horario de servicio:**
   - El chofer solicita zarpar (`requestTripStart`, que guarda `start_requested_at/by`) y puede cancelar su solicitud (`cancelTripStartRequest`).
   - El administrador del muelle de origen confirma la salida (`startTrip`, ahora exclusivo de `ADMIN` del muelle de origen, exigiendo `start_requested_at IS NOT NULL`) o la rechaza con motivo obligatorio de 3–200 caracteres (`rejectTripStart`, visible al chofer desde el último evento `TRIP_START_REJECTED` en bitácora).
   - Se retira el inicio unilateral de viajes por parte del administrador; se conserva "Terminar viaje" como respaldo operativo.
   - Confirmar llegada, abrir abordaje, solicitar salida y confirmar salida se rechazan con `SERVICE_CLOSED` cuando `evaluateServiceOpen` indica que el muelle está cerrado (suspensión > servicio extraordinario > horario semanal). Declarar muelle y terminar un viaje en curso siguen permitidos siempre.

4. **Taquilla separada por tipo y bloqueo de QR con vehículo en lancha:**
   - `/admin/taquilla` añade el selector segmentado **Lancha | Transbordador** (`?tipo=lancha|transbordador`).
   - `boardWithQr` y `sellTickets` bloquean la salida `BOARDING` del muelle y tipo seleccionados.
   - Escanear un QR con vehículo en modo `BOAT` se rechaza dentro de la transacción antes de cualquier cobro con `VEHICLE_NOT_ALLOWED_ON_BOAT` y el mensaje exacto del PO: *"Este QR trae un vehículo. Cambia a Transbordador o pide al pasajero su QR de peatón."*

## Consecuencias

- **Positivas:**
  - Lanchas y transbordadores pueden operar y abordar simultáneamente en el mismo muelle sin interferirse.
  - El administrador del muelle mantiene control real sobre llegadas y salidas, respetando siempre el horario y las suspensiones de servicio.
  - Se elimina el riesgo de cobrar un boleto de vehículo en una lancha.
  - Las salidas activas existentes al desplegar se marcan automáticamente con `arrival_confirmed_at = created_at` en la migración `20261206120000_filas_por_tipo_y_confirmaciones` para no interrumpir la operación en curso.
- **Compensaciones:**
  - El flujo de salida requiere un toque adicional de confirmación por parte del administrador (mitigado con la sección destacada "Por confirmar" en `/admin/operacion`, actualización automática cada 7 s y aviso en `/admin`).
  - Se registran 6 nuevas acciones en `audit_logs` (`DRIVER_DOCK_DECLARED`, `DEPARTURE_ARRIVAL_CONFIRMED`, `DEPARTURE_ARRIVAL_REJECTED`, `TRIP_START_REQUESTED`, `TRIP_START_REQUEST_CANCELLED`, `TRIP_START_REJECTED`), todas mapeadas en `AUDIT_ACTION_LABELS`.
