# Inventario de administración — Parte 1: operación diaria

> Comparativa entre el prototipo del equipo (`Admin*.dc.html`) y lo ya implementado en `src/app/admin/**`.
> Regla: **nada se pierde**. Todo lo que ya funciona en la app se conserva y adapta al nuevo lenguaje visual; todo lo que solo existe en el prototipo se construye completo (dominio, casos de uso, repositorio, ruta/acción, pantalla y pruebas).

## 1. Marco y navegación (`/admin/layout.tsx` y `/admin`)

| Pantalla / función | Estado | Detalle y plan en esta ronda |
|---|---|---|
| Barra superior azul marino con marca, insignia del muelle, computadora autorizada, nombre del admin y botón «Cerrar sesión» | Existe en ambos (en la app era solo menú lateral simple) | Rediseñar `src/app/admin/layout.tsx` con cabecera azul marino (`--brand`) + menú lateral agrupado en escritorio y barra desplazable en tablet/móvil, conservando `nav[aria-label="Navegación principal"]`, nombres de enlaces de las pruebas (`Avisos`, `Caja` / `Corte de caja`, etc.) y botón «Cerrar sesión» accesible en toda página. |
| Agrupación de secciones: Inicio · Operación diaria · Gestión · Análisis | Actualizado 2026-12-05 (bloque 2) | `AdminNav` usa el componente compartido `SideNav` (`tone="brand"`). Grupos finales: **Inicio** (Inicio), **Operación diaria** (Taquilla, Operación, Recargas, Corte de caja), **Gestión** (Descuentos), **Análisis** (Mapa en vivo). **Flota, Choferes, Reportes, Tarifas y Avisos** se trasladaron a `/superadmin/*` con redirecciones permanentes en `next.config.ts`. |
| Panel de inicio `/admin` | Solo en la app (era placeholder `ModulePlaceholder`) | Reemplazar el placeholder por un tablero operativo real del turno de su muelle: embarcación abordando con barra de ocupación, fila del muelle, viajes en tránsito con alertas de `max_trip_minutes`, resumen del día del muelle (`createGetDayDashboard`), turno de caja abierto, avisos activos y accesos grandes a tareas frecuentes. Conservar heading `"Administrador (taquilla)"` para `login.spec.ts`. |

## 2. Taquilla (`/admin/taquilla`)

| Pantalla / función | Estado | Detalle y plan en esta ronda |
|---|---|---|
| Escaneo de QR (lector USB con foco automático + cámara `html5-qrcode`) | Existe en ambos (`AdminEscaneo.dc.html`) | Rediseñar con entrada grande, foco automático inmediato, sin animaciones lentas en escaneos repetidos, tarjetas de resultado de alto contraste (éxito verde con lugar grande, tarifa, saldo restante, verificación de descuento y vehículo con `VehicleIcon`; error rojo con motivo y enlace a recarga si falta saldo). Conservar `role="status"` `"Abordaje registrado"`, `role="alert"` `"Escaneo rechazado"` y región `"Embarcación abordando"`. |
| Selección de vehículo al abordar transbordador | Solo en la app (#44 + QR con vehículo) | Se conserva completo: selector `Peatón / Con vehículo`, autodetección desde QR con `.V<uuid>` y desambiguación si el pasajero tiene varios vehículos. |
| Tarjeta lateral de salida actual (ocupación con barra, botón «Cerrar abordaje», fila del muelle y accesos rápidos a Recargas / Corte de caja / Lista de pasajeros) | Existe en ambos (`AdminEscaneo.dc.html`) | Incorporar columna lateral en escritorio con tarjeta «Embarcación abordando», progreso visual, fila actual del muelle, accesos rápidos y panel discreto de reglas. |
| Venta en efectivo (personas sin celular) con contadores por categoría, efectivo recibido (botones rápidos + campo libre), Total/Recibido/Cambio, boletos con folio y lugar grande, imprimir (`@media print`) y «Nueva venta» | Existe en ambos (`AdminVenta.dc.html` + #45 `TicketSalePanel`) | Rediseñar `TicketSalePanel` con contadores `− / +` por categoría vigente (con nota de pedir credencial en Estudiante/INAPAM), selector de efectivo recibido (Exacto, $20, $50, $100, $200 + campo libre), tarjetas Total/Recibido/Cambio, comprobante imprimible por bloque y botón «Nueva venta». Conservar validación de `maxTicketsPerSale`, cupo y lógica transaccional de `sellTickets`. |
| Abordajes y boletos de la salida actual con cancelación (motivo obligatorio, reembolso a saldo o salida de efectivo del turno) | Solo en la app (#45 `CancellableBoardings`) | Se conserva y rediseña con lista clara (lugar, pasajero o «Sin cuenta (boleto)», tarifa, forma de pago, hora, folio) y formulario/diálogo de cancelación con motivo obligatorio. |

## 3. Operación del muelle (`/admin/operacion` y `/admin/operacion/[id]`)

| Pantalla / función | Estado | Detalle y plan en esta ronda |
|---|---|---|
| Alerta de tiempo de abordaje excedido (`max_boarding_minutes`) | Existe en ambos (`AdminOperacion.dc.html` + #47) | Banner ámbar de alto contraste con acción directa «Cerrar abordaje» y opción «Seguir esperando» (descartable en cliente). |
| Salida abordando actual con barra de ocupación, botón «Cerrar abordaje» y enlace «Ver lista de pasajeros» (`/admin/operacion/[id]`) | Existe en ambos (`AdminOperacion.dc.html` + #43) | Rediseñar tarjeta principal con barra de ocupación, contador grande `tabular-nums`, acciones claras y enlace directo a la lista de pasajeros de esa salida. |
| Formar embarcación en fila + reordenar fila (`Subir` / `Bajar`) | Existe en ambos (`AdminOperacion.dc.html` + #43) | Conservar heading `"Formar embarcación en fila"`, selects de embarcación y muelle destino, botón `"Agregar a la fila"` y reordenamiento con botones accesibles. |
| Viajes en tránsito (respaldo del admin: iniciar/terminar viaje y alerta de `max_trip_minutes`) + enlace al mapa en vivo | Existe en ambos (`AdminOperacion.dc.html` + #49 `DockTrips`) | Integrar en la columna lateral junto a la operación del muelle, con estado, ocupación, alerta roja si excede `max_trip_minutes`, botones de respaldo y enlace a `/admin/mapa`. |
| Lista de espera (sin cobro) | Existe en ambos (`AdminOperacion.dc.html` + #43) | Rediseñar tarjeta lateral con insignia de conteo y formulario rápido. |
| Servicio extraordinario e incidentes (#47) | Solo en la app (`OperationClient`) | Se conservan ambos paneles con diseño consistente, etiquetas accesibles y feedback inmediato. |
| Cancelar salida con motivo obligatorio y reembolso masivo (#46) | Existe en ambos (`AdminOperacion.dc.html` y `/admin/operacion/[id]`) | Conservar en `/admin/operacion/[id]` con panel de confirmación claro (motivo obligatorio, aviso de reembolso y bitácora). |
| Lista de pasajeros de una salida (`/admin/operacion/[id]`, `AdminListaPasajeros.dc.html`): resumen, filtros (Todos, Con QR, Boleto en efectivo, Con descuento), tabla con hora, folio, vehículo con `VehicleIcon`, teléfono enmascarado, «Imprimir lista» y «Exportar CSV» | Parcial en app (existía tabla básica en `/admin/operacion/[id]`; faltaban filtros, hora, folio, vehículo con ícono, impresión y CSV) | Ampliar `DepartureBoardingItem` y `PrismaDepartureRepository.listBoardingsByDepartureId` (hora, folio, método de pago, tipo/color de vehículo, teléfono enmascarado `229 •••• 4521`), agregar ruta protegida `GET /api/admin/salidas/[id]/pasajeros.csv` con `requireApiRole("ADMIN")` y restricción al muelle del admin, y rediseñar `detail-client.tsx` con `@media print`. |

## 4. Recargas (`/admin/recargas`)

| Pantalla / función | Estado | Detalle y plan en esta ronda |
|---|---|---|
| 1. Buscar pasajero por correo, celular o código QR | Parcial en app (buscaba por correo o celular; faltaba QR y tarjeta con iniciales/categoría/celular enmascarado) | Ampliar búsqueda para aceptar también código QR (`PL1.…`, verificando la credencial para identificar al pasajero) además de correo/celular; mostrar tarjeta con iniciales, nombre, celular enmascarado, categoría vigente y saldo grande. Conservar label `"Correo o celular del pasajero"` y botón `"Buscar pasajero"`. |
| 2. Monto (botones rápidos + campo libre) y efectivo recibido (Exacto, $100, $200, $500 + libre) con Recarga/Recibido/Cambio, alerta si no alcanza y comprobante imprimible + «Nueva recarga» | Parcial en app (existía monto libre #37; faltaban botones rápidos, cálculo de cambio e impresión) | Rediseñar `WalletManager` conservando `#cash-top-up-amount`, botón `"Registrar recarga"` y `role="status"` con `"Recarga"`, añadiendo montos rápidos, cálculo de cambio en cliente, comprobante imprimible (`@media print`) y «Nueva recarga». |
| Panel lateral: Reembolso o ajuste de saldo (#37) | Existe en ambos (`AdminRecarga.dc.html` + #37) | Mover a columna lateral con selector claro (Reembolso, Ajuste a favor, Ajuste en contra), motivo obligatorio y bitácora. |
| Panel lateral: Últimas recargas de tu turno + enlace a Corte de caja | Solo en prototipo (`AdminRecarga.dc.html`) | Agregar consulta en servidor (`listRecentCashTopUpsByAdmin`) para mostrar las últimas recargas del turno abierto del admin y enlace a `/admin/caja`. |

## 5. Corte de caja (`/admin/caja`)

| Pantalla / función | Estado | Detalle y plan en esta ronda |
|---|---|---|
| Resumen del turno abierto (recargas en efectivo, boletos de taquilla, devoluciones en efectivo, efectivo esperado, cobros con saldo informativos) | Parcial en app (#70 tenía tabla de 3 conceptos + total; faltaban tarjetas KPI y cobros con saldo informativos) | Rediseñar con tarjetas KPI del turno + conservar `table[aria-label="Corte del turno abierto"]`, `Total a entregar` y `table[aria-label="Corte del último turno cerrado"]` para `caja.spec.ts`. |
| Conteo de efectivo declarado, diferencia (faltante/sobrante) y explicación opcional/obligatoria si hay diferencia + cierre de turno con bitácora | Parcial en app (el cierre no guardaba conteo declarado ni nota de diferencia) | Agregar campos `counted_cash` y `difference_note` en `cash_shifts` (migración Prisma), actualizar `closeOpenShift` para persistirlos y registrarlos en `audit_logs`, y mostrar calculadora de conteo/diferencia en `/admin/caja` (si el admin no ingresa un monto distinto, asume el esperado para que `caja.spec.ts` siga pasando). |
| Movimientos en efectivo del turno (tabla con hora, tipo, pasajero, folio, monto) | Solo en prototipo (`AdminCorte.dc.html`) | Agregar consulta en `PrismaCashShiftRepository` para listar los movimientos en efectivo recientes del turno abierto. |
| Imprimir corte / exportar CSV | Solo en prototipo (`AdminCorte.dc.html`) | Agregar botón «Imprimir corte» (`window.print()` con `@media print`) y descarga CSV del corte actual. |
| Tablero del día por muelle (#70) | Solo en la app (`src/app/admin/caja/page.tsx`) | Conservar `table[aria-label="Tablero del día por muelle"]` adaptado al diseño. |

## 6. Reportes (trasladado a `/superadmin/reportes` el 2026-12-05, issue #75)

> Movido a `/superadmin/reportes` y `GET /api/superadmin/reportes/export.csv` (solo `SUPERADMIN`) en el bloque 1; `/admin/reportes/:path*` redirige permanentemente a `/superadmin/reportes/:path*`. Ver `docs/rediseno/superadmin-inventario.md`.

| Pantalla / función | Estado | Detalle y plan en esta ronda |
|---|---|---|
| Caso de uso + repositorio de reportes (`src/domain/reports/`, `src/application/reports/`, `src/infrastructure/reports/`) | Solo en prototipo (`AdminReportes.dc.html`, issue #75) | Crear completo: rango de fechas en hora de México (`hoy`, `7d`, `mes`, `libre`), alcance al muelle del `ADMIN` (y ambos muelles / selector para `SUPERADMIN`), ingresos por forma de pago (saldo/QR, efectivo, recargas en línea), recargas, reembolsos, viajes realizados y cancelados, pasajeros por categoría, vehículos por tipo, ocupación promedio, horas pico, serie por día y comparación con periodo anterior. Validación Zod y pruebas unitarias ≥ 80 %. |
| Pantalla `/admin/reportes` con KPIs, gráficas SVG propias accesibles (barras por día, barras por hora, barras apiladas por forma de pago + tablas equivalentes para lectores de pantalla), filtros y tabla de detalle | Solo en prototipo (`AdminReportes.dc.html`) | Crear pantalla completa sin dependencias nuevas, respetando tokens de marca y `@media print`. |
| Exportar CSV protegido (`GET /api/admin/reportes/export.csv`) | Solo en prototipo (`AdminReportes.dc.html`) | Crear ruta API delgada protegida con `requireApiRole("ADMIN", "SUPERADMIN")`, restringida al muelle del admin. |

## 7. Parte 2: gestión del muelle, arqueo ciego y mapa en vivo

> Inventario de las pantallas de gestión y mejoras operativas de la parte 2. Se aplica la misma regla: **todo lo que hoy funciona se conserva** (validaciones, RBAC, bitácora, pruebas) y **lo que solo está en el prototipo se construye completo**.

### 7.1 Arqueo ciego en corte de caja (`/admin/caja`)

| Pantalla / función | Estado | Detalle y plan en esta ronda |
|---|---|---|
| Ocultar efectivo esperado en el turno abierto antes de declarar el conteo (decisión del PO) | Cambio de regla de negocio sobre Parte 1 | El campo «Efectivo contado en caja (MXN)» empieza **vacío** y en el turno abierto se ocultan los totales de efectivo esperado (se conservan solo los conteos de operaciones y los cobros con saldo informativos). Al enviar, el servidor valida con Zod (≥ 0, máx. 2 decimales) y calcula esperado vs. contado en `cash-desk.ts`: si cuadra, cierra directo; si hay diferencia, responde pidiendo explicación (faltante en rojo / sobrante en verde) y solo entonces muestra el esperado; el cierre con diferencia exige nota obligatoria. `GET /api/admin/caja/corte.csv` solo exporta turnos cerrados para no filtrar el esperado de un turno abierto. |

### 7.2 Flota (trasladado a `/superadmin/flota` el 2026-12-05, `AdminFlota.dc.html`)

> Movido a `/superadmin/flota` (solo `SUPERADMIN`) en el bloque 1; `/admin/flota/:path*` redirige permanentemente. Ver `docs/rediseno/superadmin-inventario.md`.

| Pantalla / función | Estado | Detalle y plan en esta ronda |
|---|---|---|
| Contadores KPI por estado (Activas, En mantenimiento, Embargadas, Fuera de servicio) | Solo en prototipo (`AdminFlota.dc.html`) | Agregar tarjetas KPI por estado en `/admin/flota` calculadas sobre toda la flota. |
| Tabla/lista de embarcaciones con muestra de color, ícono de lancha/transbordador, código, matrícula, capacidad (40 pasajeros / vehículos en transbordador), estado con insignia, chofer asignado y estado operativo en vivo | Parcial en app (faltaban muestra de color, ícono, chofer asignado y estado «En operación») | Ampliar `VesselSummary` y `PrismaVesselRepository.list` para incluir el chofer asignado activo y si la embarcación está en una salida activa (`QUEUED`/`BOARDING`/`BOARDING_CLOSED`/`IN_TRANSIT`). Crear ícono `VesselIcon` coherente con `VehicleIcon`. |
| Filtros por tipo y estado | Solo en la app (`?kind=&status=`) | Conservar y adaptar al diseño con chips/selects claros y botón de limpiar. |
| Alta y edición de embarcación (`/admin/flota/nueva` y `/admin/flota/[id]`) con selector visual de tipo, color con muestra en vivo y capacidades por tipo de vehículo en transbordador | Existe en ambos (`AdminFlota.dc.html` + #11) | Rediseñar `VesselForm` con selector visual Lancha/Transbordador, vista previa del color e ícono, y tarjetas por tipo de vehículo cuando es Transbordador. Conservar validaciones y bitácora. |
| Cambio de estado con motivo obligatorio, historial de cambios y bloqueo si la embarcación está en tránsito (#12) | Existe en ambos (`AdminFlota.dc.html` + #12) | Rediseñar `VesselStatusForm` con botones visuales de los 4 estados y motivo obligatorio; verificar en servidor/repositorio que no se permita sacar de `ACTIVE` una embarcación `IN_TRANSIT`; corregir color de insignia `toStatus` en historial y envolver páginas en `<Suspense>`. |

### 7.3 Choferes (trasladado a `/superadmin/choferes` el 2026-12-05, `AdminChoferes.dc.html`)

> Movido a `/superadmin/choferes` (solo `SUPERADMIN`) en el bloque 1; `/admin/choferes/:path*` redirige permanentemente. Ver `docs/rediseno/superadmin-inventario.md`.

| Pantalla / función | Estado | Detalle y plan en esta ronda |
|---|---|---|
| Lista de choferes con avatar de iniciales, teléfono, embarcación asignada, estado de cuenta, indicador «En viaje ahora» y viajes de hoy | Parcial en app (existían nombre, correo, teléfono, embarcaciones asignadas y estado de cuenta; faltaban «En viaje ahora» y viajes de hoy) | Ampliar `DriverSummary` y `PrismaDriverRepository.listDrivers` con conteo de viajes de hoy (en hora de México) y si tiene un viaje `IN_TRANSIT` ahora. Conservar buscador y enlace «Gestionar». |
| Detalle del chofer (`/admin/choferes/[id]`): editar datos, asignar/retirar embarcación (solo ACTIVAS, una asignación activa por chofer/embarcación) e historial de últimos viajes | Parcial en app (existía editar datos y asignar/retirar #13/#66; faltaba historial de últimos viajes del chofer) | Ampliar `DriverDetail` y `PrismaDriverRepository.getDriverDetail` con los últimos viajes del chofer (`departures` donde `driverId` coincide, con origen, destino, pasajeros y fecha) y viajes de hoy. Rediseñar `DriverDetailClient` conservando todas las validaciones y bitácora. |

### 7.4 Tarifas (trasladado a `/superadmin/tarifas` el 2026-12-05, `AdminTarifas.dc.html`)

> Movido a `/superadmin/tarifas` (solo `SUPERADMIN`) en el bloque 2; `/admin/tarifas/:path*` redirige permanentemente. Ver `docs/rediseno/superadmin-inventario.md`.

| Pantalla / función | Estado | Detalle y plan en esta ronda |
|---|---|---|
| Tarifas vigentes de Lancha (General/Estudiante/INAPAM) y Transbordador (Peatón y por tipo de vehículo) | Existe en ambos (`AdminTarifas.dc.html` + #14/#15) | Rediseñar en tarjetas claras con `tabular-nums`, `VehicleIcon` por tipo de vehículo y fecha de vigencia. |
| Cambio de tarifa con fecha de inicio (`validFrom`) y confirmación antes/después | Parcial en app (el caso de uso `set-fare` ya soporta `validFrom`, pero el formulario solo cambiaba al instante y sin confirmación antes/después) | Rediseñar con formulario/modal de cambio que acepte fecha de inicio (inmediata o programada), muestre resumen claro de **Antes → Después** para confirmar antes de guardar, y conserve la regla de una tarifa vigente por combinación y la bitácora. |
| Historial de tarifas (servicio, categoría, monto, vigente desde/hasta, quién registró) | Parcial en app (faltaba columna «Registró») | Ampliar `FareRecord` y `prismaFareRepository.listHistory` con `createdByName` para mostrar quién registró cada tarifa. |

### 7.5 Descuentos compartido (`/admin/descuentos` y `/superadmin/descuentos`, `AdminDescuentos.dc.html`)

> Vista compartida vía `DiscountReviewView` (`src/components/discounts/discount-review-view.tsx`): `/admin/descuentos` exige `ADMIN` y `/superadmin/descuentos` exige `SUPERADMIN` (sin redirección). Incluye búsqueda en servidor por nombre o correo (`?q=`, 2–80 caracteres) para uso rápido en taquilla.

| Pantalla / función | Estado | Detalle y plan en esta ronda |
|---|---|---|
| Solicitudes pendientes Estudiante/INAPAM con vista de credencial, aprobación con vigencia rápida (6 meses, 1 año o fecha específica) y rechazo con motivo obligatorio (#18) | Existe en ambos (`AdminDescuentos.dc.html` + #18) | Rediseñar en diseño maestro-detalle (lista lateral + panel de revisión con foto de credencial ampliable, accesos rápidos de vigencia y bloqueo de revisión simultánea). |
| Filtros (Pendientes / Aprobados vigentes / Por vencer / Rechazados) y lista de descuentos aprobados vigentes y por vencer (≤ 30 días) | Solo en la parte 2 (ampliación pedida sobre #18) | Agregar consulta en `PrismaDiscountRepository` y caso de uso `listAdminDiscounts` para listar pendientes, aprobados vigentes (resaltando los próximos a vencer en ≤ 30 días) y recientes rechazados, con filtros por estado y tipo. |

### 7.6 Horario de servicio y avisos (trasladado a `/superadmin/avisos` el 2026-12-05, `AdminHorario.dc.html`)

> Movido a `/superadmin/avisos` (solo `SUPERADMIN`, con selector de muelle `?muelle=`) en el bloque 2; `/admin/avisos/:path*` redirige permanentemente. En `/admin` los avisos activos se muestran como información de solo lectura. Ver `docs/rediseno/superadmin-inventario.md`.

| Pantalla / función | Estado | Detalle y plan en esta ronda |
|---|---|---|
| Avisos a pasajeros (#73) con selector de ícono de clima, vista previa animada y cierre respetando muelle | Existe en ambos (`AdminHorario.dc.html` + #73) | Conservar la ruta `/admin/avisos`, el enlace `"Avisos"` en `AdminNav`, el heading `"Avisos a pasajeros"`, las etiquetas (`"Alcance"`, `"Título del aviso"`, `"Mensaje para los pasajeros"`), botones (`"Publicar aviso"`, `"Finalizar ahora"`) y el selector de íconos de clima + vista previa para mantener 100 % compatibilidad con `tests/e2e/avisos.spec.ts`. |
| Edición del horario semanal por muelle (lunes a domingo, apertura/cierre) | Solo en prototipo (`AdminHorario.dc.html`; la tabla `service_hours` ya existe en Prisma) | Crear dominio/caso de uso/repositorio (`src/domain/schedule/`, `src/application/schedule/update-service-hours.ts`, `src/infrastructure/schedule/prisma-schedule-repository.ts`) para leer y actualizar `service_hours` del muelle del admin con validación Zod (`opensAt < closesAt`), transacción y bitácora (`SERVICE_HOURS_UPDATED`), respetando la regla `isWithinServiceHours` usada en la fila de salidas. |
| Suspensión de servicio y servicio extraordinario (#47) | Existe en ambos (`AdminHorario.dc.html` + `/admin/operacion`) | Integrar en `/admin/avisos` el banner de suspensión activa con botón «Reanudar servicio», la acción de suspender por clima (creando override `SUSPENSION` + aviso automático) y el acceso/panel de servicio extraordinario (#47) vinculado a `/admin/operacion`. |

### 7.7 Mapa en vivo compartido (`/admin/mapa` y `/superadmin/mapa`, #72)

> Vista compartida vía `StaffLiveMapView` (`src/components/live-map/staff-live-map-view.tsx`): `/admin/mapa` exige `ADMIN` y `/superadmin/mapa` exige `SUPERADMIN`, ambos con ocupación y alertas de `max_trip_minutes`.

| Pantalla / función | Estado | Detalle y plan en esta ronda |
|---|---|---|
| Mapa girado con MapLibre + OSM + ocupación visible para admin + lista lateral de embarcaciones en tránsito con llegada estimada, chofer y alerta de `max_trip_minutes` | Parcial en app (existía `/admin/mapa` con `LiveMap showOccupancy`, pero en columna única y sin alerta de `max_trip_minutes`) | Enriquecer `LiveVessel` con `departedAt` y `maxTripMinutes` (desde `system_settings`) o `exceededMaxTripMinutes` en `get-live-map`, y dar a `/admin/mapa` un layout de escritorio en 2 columnas (mapa principal + panel lateral de embarcaciones en tránsito con ocupación, chofer, ETA y alerta roja si el viaje supera `max_trip_minutes`). |

## 8. Ronda 2: filas separadas por tipo y confirmaciones del chofer (2026-12-06)

| Pantalla / función | Detalle implementado |
|---|---|
| Tablero `/admin` | Muestra aviso ámbar destacado con el conteo de llegadas y solicitudes de salida pendientes por confirmar y enlace directo `"Revisar en Operación"`. |
| Taquilla `/admin/taquilla` | Selector segmentado **Lancha | Transbordador** (`VesselKindTabs`, `aria-pressed`, ≥ 44 px, `?tipo=lancha|transbordador` validado con Zod). `boardWithQr` y `sellTickets` bloquean la salida `BOARDING` de ese muelle y tipo. Escanear QR con vehículo en modo Lancha se rechaza sin cobro con `VEHICLE_NOT_ALLOWED_ON_BOAT` y el aviso del PO. En modo Lancha no se ofrecen tarifas de vehículo. La lista de abordajes cancelables muestra el tipo (`Lancha` / `Transbordador`) de cada salida. |
| Operación `/admin/operacion` | Sección superior destacada **"Por confirmar"** (ámbar, con hora y chofer) para confirmar o rechazar con motivo obligatorio (`ConfirmDialog`) tanto **Llegadas** como **Solicitudes de salida**; auto-refresco cada 7 s con `router.refresh()` pausado cuando la pestaña no está visible; dos paneles independientes (**Lanchas** y **Transbordador**) cada uno con su salida abordando, botón «Abrir abordaje» si hay fila confirmada, «Cerrar abordaje» y reordenamiento de su fila; se retira el «Iniciar viaje» unilateral en `DockTrips`/`trip-actions.ts` y se conserva «Terminar viaje» de respaldo y alerta de `max_trip_minutes`. |
