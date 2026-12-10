# ADR 0006: Solicitudes de suspensión y servicio extraordinario entre muelles

- **Fecha:** 2026-12-08
- **Estado:** Aceptada
- **Autores:** Omar (Product Owner + Arquitectura), con Claude y Antigravity

## Contexto

El servicio opera como un cruce continuo entre exactamente dos muelles (Coatzacoalcos y Villa Allende). Permitir que el administrador de un solo muelle active servicio extraordinario o suspenda el servicio de forma unilateral generaba estados inconsistentes entre ambas terminales (un muelle abierto y el otro cerrado o suspendido), confundiendo tanto a los choferes como a los pasajeros.

Además, durante la revisión operativa del Product Owner surgieron dos mejoras complementarias que se implementan en el mismo bloque:

1. **Salida cancelada en espera de muelle (punto 6):** tras cancelar una salida, la embarcación nunca debe conservar ni generar automáticamente otra salida activa en ningún muelle; el chofer debe ver el aviso de cancelación y volver a declarar en qué muelle se encuentra.
2. **Fila de embarcaciones con salida estimada para el pasajero (punto 7):** en el tablero "Muelles ahora" (`/pasajero`), los pasajeros necesitaban ver no solo la embarcación que aborda ahora y las que vienen en camino, sino también las que están en fila por tipo (Lancha / Transbordador) con su hora estimada de salida, respetando horario y suspensiones.

## Decisión

1. **Solicitudes entre muelles (`dock_service_requests`, migración `20261208120000_solicitudes_de_servicio_entre_muelles`):**
   - Se agregan los enums `service_request_kind` (`SUSPEND`, `RESUME`, `EXTRA_ON`, `EXTRA_OFF`) y `service_request_status` (`PENDING`, `ACCEPTED`, `REJECTED`, `CANCELLED`), y la tabla `dock_service_requests` con:
     - `CHECK (requesting_dock_id <> target_dock_id)`.
     - `CHECK (kind <> 'EXTRA_ON' OR extra_ends_at IS NOT NULL)`.
     - `CHECK ((status = 'PENDING') = (responded_at IS NULL))`.
     - Índice único parcial `dock_service_requests_one_pending_per_dock` sobre `(requesting_dock_id) WHERE status = 'PENDING'` (un muelle solo puede tener una solicitud pendiente a la vez; colisión `P2002` mapeada a `SERVICE_REQUEST_PENDING`).
   - Los administradores de muelle ya no aplican cambios directos (`setExtraServiceAction` se reemplaza): envían una solicitud (`requestServiceChange`) al otro muelle, pueden retirarla mientras esté pendiente (`cancelServiceChangeRequest`), y el administrador del muelle destino la acepta o la rechaza con motivo obligatorio (`respondServiceChangeRequest`).
   - El área del administrador (`vessel_scope`) no restringe estas solicitudes: cualquier administrador asignado al muelle puede solicitar y responder.
   - Al aceptar, en **una sola transacción** con `SELECT … FOR UPDATE` y `updateMany` condicionado a `status = 'PENDING'` (control de concurrencia contra doble respuesta), se aplica el cambio a **ambos muelles** mediante `applyServiceChangeToDocksInTx` y se registra la bitácora (`SERVICE_CHANGE_ACCEPTED` / `SERVICE_CHANGE_REJECTED`).
   - Si una solicitud es rechazada, no se aplica ningún cambio y el muelle solicitante ve el motivo una vez (en las últimas 24 horas).

2. **Superadministrador general (`/superadmin/avisos`):**
   - La suspensión/reanudación y el servicio extraordinario ejecutados por el superadministrador dejan de seleccionarse por muelle y se aplican de inmediato a **todos los muelles** en una sola transacción (`applyGlobalServiceChange`).
   - Cualquier solicitud `PENDING` del mismo tipo se marca automáticamente como `CANCELLED` con `response_reason = "Resuelta por el superadministrador"`.
   - El horario semanal conserva el selector por muelle (`?muelle=`).

3. **Notas complementarias de este bloque:**
   - **Cancelación de salida:** `createCancelDeparture` cancela explícitamente dentro de la misma transacción cualquier otra salida no terminada (`QUEUED`, `BOARDING`, `BOARDING_CLOSED`) de la misma embarcación en cualquier muelle, renumera las filas afectadas y no crea ninguna salida nueva. En `/chofer`, `PrismaDriverVesselsReader` expone la cancelación más reciente si es posterior a cualquier otra salida para mostrar el aviso ámbar sobre el bloque «Sin muelle».
   - **Fila estimada en `/pasajero`:** `estimateQueueDepartures` (`src/domain/passenger-info/eta.ts`) calcula las salidas acumuladas de la fila por muelle y tipo usando el ritmo medible de la embarcación en abordaje o `max_boarding_minutes` como respaldo, omitiendo hora para unidades «Por confirmar llegada» y mostrando «Servicio cerrado» / «Servicio suspendido» cuando `evaluateServiceOpen` indica cierre o suspensión.

## Consecuencias

- **Positivas:**
  - Ambos muelles permanecen sincronizados ante suspensiones y servicio extraordinario, con respaldo de ambos administradores y trazabilidad completa en `audit_logs` (`SERVICE_CHANGE_REQUESTED`, `SERVICE_CHANGE_REQUEST_CANCELLED`, `SERVICE_CHANGE_ACCEPTED`, `SERVICE_CHANGE_REJECTED`).
  - El control de concurrencia con `FOR UPDATE` + `updateMany` impide aplicar cambios duplicados si dos administradores responden al mismo tiempo.
  - Los pasajeros obtienen visibilidad realista de la fila sin exponer datos personales del chofer, y los choferes tienen claridad inmediata tras una cancelación administrativa.
- **Compensaciones:**
  - Aplicar una suspensión o servicio extraordinario desde `/admin/operacion` requiere la confirmación del otro muelle (mitigado con el bloque destacado «Solicitudes recibidas» con auto-refresco cada 7 s, conteo en `/admin`, y la facultad inmediata del superadministrador para emergencias).
