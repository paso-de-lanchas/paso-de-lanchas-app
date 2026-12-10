# Inventario del chofer (`/chofer`)

> Comparativa entre los prototipos del equipo (`ChoferEmbarcaciones.dc.html` y `ChoferViaje.dc.html`) y lo ya implementado en la aplicación (`src/app/chofer/**`, `src/application/trips/**`, `src/infrastructure/trips/**`, `src/app/api/chofer/ubicacion/**`, `src/domain/trips/**`).
> Regla: **nada se pierde**. Se conserva toda la seguridad (RBAC en servidor, bloqueo de muelle en transacción, tope de puntos GPS por minuto, cola sin conexión y Wake Lock) y se construye todo lo que faltaba en frontend y backend.

## 1. Mis embarcaciones (`/chofer`, `ChoferEmbarcaciones.dc.html`)

| Pantalla / función | Estado previo | Plan en esta ronda |
|---|---|---|
| Encabezado `"Hola, {nombre} · Chofer"`, `h1` `"Mis embarcaciones"` y botón `"Salir"` (con nombre accesible `"Cerrar sesión"`) | Parcial (tenía `h1 "Chofer"`, `"Hola, {nombre}"` y `LogoutButton` enlace; además un `<header>` duplicado en `layout.tsx`) | Simplificar `src/app/chofer/layout.tsx` sin barra redundante; mostrar `"Hola, {nombre} · Chofer"`, `<h1>Mis embarcaciones</h1>` y `LogoutButton variant="chofer"` (texto visible `"Salir"` con `sr-only` `" (Cerrar sesión)"` para conservar accesibilidad y `login.spec.ts`). |
| Tarjeta por embarcación asignada con ícono por tipo/color (`VesselIcon`), nombre, color, capacidad y estado con insignia | Parcial (`DriverVessel` solo traía `vesselId`, `code`, `name` y `departure` básico; faltaban `kind`, `color`, `passengerCapacity`, `status` de la embarcación y `queuePosition`) | Ampliar `DriverVessel`, `DriverVesselDeparture`, `listMyVessels` y `PrismaDriverVesselsReader` con `kind`, `color`, `passengerCapacity`, `status`, `queuePosition`, códigos de muelle (`originDockCode`, `destinationDockCode`) y `vehicleCapacities` para transbordadores. Renderizar con `VesselIcon`. |
| Detalle de salida abordando: Muelle, Destino, `"Pasajeros a bordo N / capacidad"` con barra y vehículos en transbordador | Parcial (mostraba texto plano de ocupación; sin tarjetas Muelle/Destino, barra ni vehículos) | Tarjetas de alto contraste Muelle/Destino, barra de ocupación con `tabular-nums` y desglose de vehículos cuando la embarcación es `FERRY`. |
| Botón grande `"Iniciar viaje"` (≥ 60 px), nota informativa y confirmación si la lancha no está llena | Parcial (botón de 56 px sin nota ni confirmación de lugares libres) | Botón ≥ 64 px (`pressable`, alto contraste para sol y guantes), nota `"Al iniciar se cierra el abordaje y se comparte tu ubicación con los pasajeros."` y `window.confirm` indicando cuántos lugares quedan libres cuando `availableSeats > 0`. |
| Estado `"En fila"` con posición y muelle; estado inactivo (`En mantenimiento`, `Embargada`, `Fuera de servicio`) con explicación | Parcial (no mostraba `queuePosition` ni el estado de embarcaciones inactivas) | Mostrar muelle y posición en la fila cuando está `QUEUED`; si `vessel.status !== "ACTIVE"`, deshabilitar inicio (`canStart = false`) y mostrar `"No puede iniciar viajes hasta que el administrador la marque como Activa."`. |
| Actualización periódica ligera cada ~10 s mientras la pantalla está visible | No existía | Crear `GET /api/chofer/embarcaciones` con `requireApiRole("DRIVER")` reutilizando `listMyVessels` y `listDriverTodayTrips`; consultar cada 10 s solo cuando `document.visibilityState === "visible"`. |
| Aviso inferior sobre GPS y datos | Solo en prototipo | Agregar tarjeta inferior informativa con ícono de ubicación sobre GPS y datos activos. |

## 2. Viaje en tránsito y viaje terminado (`/chofer`, `ChoferViaje.dc.html`)

| Pantalla / función | Estado previo | Plan en esta ronda |
|---|---|---|
| Vista dedicada `"Viaje en tránsito"` al iniciar (estado desde servidor, sobrevive recargas) con insignia `"En tránsito"`, tarjeta azul `"{embarcación} · {origen} → {destino}"`, cronómetro grande `mm:ss` (`tabular-nums`) y `"N pasajeros a bordo"` | Parcial (mostraba la misma tarjeta de embarcación con `TripTracker` debajo; sin cronómetro ni vista dedicada) | Crear `ActiveTripView` activada automáticamente cuando el servidor reporta una salida `IN_TRANSIT`. Cronómetro real en `mm:ss` calculado desde `departedAt` del servidor (`elapsedSeconds`, `formatTripTimer`). |
| Estado del GPS real (`trip-tracker.tsx`): `"Compartiendo tu ubicación · último envío hace N s"` (verde, `role="status"`), `"Sin señal de GPS o de datos"` (ámbar, `role="alert"`), `"Permiso de ubicación denegado"` con instrucciones, y contador de puntos en cola sin conexión | Existe la lógica real (`watchPosition`, lotes cada 4 s, cola de hasta 500 puntos, manejo de 401/429/409/5xx, `queueMicrotask` y Wake Lock); la UI era básica y no mostraba `"último envío hace N s"` | Conservar intacta la lógica de red/cola/Wake Lock en `TripTracker`, quitar `console.log` de depuración, rastrear `lastSentAt` y última coordenada para el mini mapa, y rediseñar las tarjetas de estado con alto contraste. |
| Mini mapa ligero del recorrido con posición del chofer y progreso del cruce (`%` y `"quedan ~N min"`) | No existía | Crear `CrossingMiniMap` en SVG ligero usando el trazo real `CROSSING_ROUTE_POINTS` (`src/domain/map/crossing-route.ts`) y `calculateCrossingProgress` (`src/domain/trips/crossing-progress.ts`): 0 datos móviles extra, funciona sin señal y con `<title>` de una sola cadena. |
| Aviso de pantalla encendida (Wake Lock) | Existe en texto pequeño | Mostrar con ícono de celular: `"La pantalla se mantiene encendida durante el viaje. No cierres la app."`. |
| Alerta si el viaje supera `max_trip_minutes` | Solo existía en `/admin/operacion` y `/admin/mapa` | Leer `max_trip_minutes` (`getMaxTripMinutes`) y mostrar alerta roja clara para el chofer cuando el tiempo transcurrido supera ese máximo. |
| Botón rojo grande `"Terminar viaje"` (≥ 64 px) con nota `"Termina el viaje solo al llegar al muelle de {destino}."` y advertencia si el viaje es mucho más corto que `crossing_minutes` | Parcial (botón outline de 56 px con confirm genérico) | Botón rojo `#a32020` de 64 px conservando nombre accesible `"Terminar viaje"` y `window.confirm` (compatible con `flujo-completo.spec.ts`); si el viaje lleva mucho menos que `crossing_minutes` (`isTripTooShort`), el confirm lo advierte explícitamente. |
| Vista `"Viaje terminado"` con palomita, duración, pasajeros, `"ubicación ya no se comparte"`, tarjeta `"Se abrió tu salida de regreso"` (muelle, posición y rumbo `{origen} → {destino}`) y botón `"Ir a mis embarcaciones"` | No existía (al terminar volvía de golpe a la lista) | Ampliar `finishTripAction` para devolver `FinishedTripSummary` (objeto plano con datos reales de `finishTrip` / `createReturnDeparture`) y renderizar la vista `"Viaje terminado"` sin botones simulados del prototipo. |

## 3. Historial del día del chofer ("Mis viajes de hoy")

| Pantalla / función | Estado previo | Plan en esta ronda |
|---|---|---|
| Caso de uso `listDriverTodayTrips` y repositorio `PrismaDriverTodayTripsReader` filtrando solo SUS viajes finalizados del día en `America/Mexico_City` | No existía | Crear puerto `DriverTodayTripsReader`, regla de rango diario en hora de México (`mexicoCityDayBounds`), caso de uso `createListDriverTodayTrips` y repositorio Prisma `PrismaDriverTodayTripsReader`. |
| Sección colapsable `"Mis viajes de hoy"` en `/chofer` con hora de salida y llegada, ruta, duración y pasajeros | No existía | Renderizar debajo de las embarcaciones en `/chofer` con `<details>`, horas en `America/Mexico_City` y cifras en `tabular-nums`; poblar viajes del día en `scripts/dev-demo.ts`. |

## 4. Compatibilidad y pruebas

| Elemento | Plan |
|---|---|
| `TripActionButton` (`src/app/chofer/trip-action-button.tsx`) | Se conserva intacto porque `src/app/admin/operacion/dock-trips.tsx` lo importa. |
| `tests/e2e/login.spec.ts` | Actualizar el heading esperado del chofer de `"Chofer"` a `"Mis embarcaciones"` conservando la verificación de cierre de sesión con `"Cerrar sesión"`. |
| `tests/e2e/flujo-completo.spec.ts` | Registrar `driver.on("dialog", ...)` antes de `"Iniciar viaje"` (ahora confirma si quedan lugares libres) y verificar `"Viaje en tránsito"`, `"Terminar viaje"` y `"Villa Allende → Coatzacoalcos"`. |
| Pruebas nuevas | Unitarias para cronómetro/duración/viaje corto (`trip-rules.test.ts`), progreso del cruce (`crossing-progress.test.ts`), historial del día (`list-driver-today-trips.test.ts`), `list-my-vessels.test.ts` ampliado, endpoint `GET /api/chofer/embarcaciones` (`route.test.ts`), y nueva E2E `tests/e2e/chofer.spec.ts`. |

## 5. Ronda 2: declaración de muelle y confirmaciones del admin (2026-12-06)

| Estado / función | Comportamiento actual |
|---|---|
| Sin muelle (sin salida activa) | Muestra `"¿En qué muelle estás?"` con dos botones ≥ 64 px (`"Estoy en Coatzacoalcos"` / `"Estoy en Villa Allende"`). Permitido incluso fuera de horario (`declareDockAction` → `createDeclareDriverDock`). |
| Por confirmar llegada (`QUEUED` sin `arrivalConfirmedAt`) | Insignia ámbar `"Por confirmar llegada"`, aviso `"Esperando que el admin de {muelle} confirme que estás aquí"` y enlace `"Me equivoqué de muelle"` para corregir al otro muelle. |
| En fila confirmada (`QUEUED` con `arrivalConfirmedAt`) | Muestra `"En fila ({pos} de {total} lanchas/transbordadores)"` y acción secundaria `"Cambiar de muelle"` (vuelta vacía) protegida con `ConfirmDialog` (`"Perderás tu lugar en la fila de {muelle}"`). |
| Abordando / Abordaje cerrado | Muestra ocupación, vehículos en transbordador, motivo de rechazo previo si el admin rechazó una solicitud anterior y botón principal ≥ 64 px **"Solicitar salida"** (`requestTripStartAction`, deshabilitado con `"Muelle cerrado · abre {hora}"` si el muelle está cerrado). |
| Salida solicitada (`startRequestedAt` no nulo) | Muestra `"Esperando confirmación del admin…"` y botón `"Cancelar solicitud"` (`cancelTripStartRequestAction`). Al confirmar el admin en `/admin/operacion`, el polling cada 10 s (`GET /api/chofer/embarcaciones`) pasa automáticamente a `"Viaje en tránsito"`. |
| Viaje terminado | El resumen indica que la embarcación quedó `"Por confirmar llegada"` en el muelle de destino (ya no abre abordaje sola). |
| Pruebas | Unitarias (`declare-driver-dock.test.ts`, `request-trip-start.test.ts`, `start-trip.test.ts`), `route.test.ts` y nueva E2E `tests/e2e/chofer-confirmaciones.spec.ts` con dos contextos (chofer + admin). |
