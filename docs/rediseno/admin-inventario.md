# Inventario de administración — Parte 1: operación diaria

> Comparativa entre el prototipo del equipo (`Admin*.dc.html`) y lo ya implementado en `src/app/admin/**`.
> Regla: **nada se pierde**. Todo lo que ya funciona en la app se conserva y adapta al nuevo lenguaje visual; todo lo que solo existe en el prototipo se construye completo (dominio, casos de uso, repositorio, ruta/acción, pantalla y pruebas).

## 1. Marco y navegación (`/admin/layout.tsx` y `/admin`)

| Pantalla / función | Estado | Detalle y plan en esta ronda |
|---|---|---|
| Barra superior azul marino con marca, insignia del muelle, computadora autorizada, nombre del admin y botón «Cerrar sesión» | Existe en ambos (en la app era solo menú lateral simple) | Rediseñar `src/app/admin/layout.tsx` con cabecera azul marino (`--brand`) + menú lateral agrupado en escritorio y barra desplazable en tablet/móvil, conservando `nav[aria-label="Navegación principal"]`, nombres de enlaces de las pruebas (`Avisos`, `Caja` / `Corte de caja`, etc.) y botón «Cerrar sesión» accesible en toda página. |
| Agrupación de secciones: Operación diaria · Gestión · Análisis | Solo en la app (mejorada) | Agrupar los enlaces en: **Operación diaria** (Inicio, Taquilla, Operación, Recargas, Corte de caja), **Gestión** (Flota, Choferes, Tarifas, Descuentos, Horario y avisos), **Análisis** (Reportes, Mapa en vivo). |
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

## 6. Reportes (`/admin/reportes`, issue #75)

| Pantalla / función | Estado | Detalle y plan en esta ronda |
|---|---|---|
| Caso de uso + repositorio de reportes (`src/domain/reports/`, `src/application/reports/`, `src/infrastructure/reports/`) | Solo en prototipo (`AdminReportes.dc.html`, issue #75) | Crear completo: rango de fechas en hora de México (`hoy`, `7d`, `mes`, `libre`), alcance al muelle del `ADMIN` (y ambos muelles / selector para `SUPERADMIN`), ingresos por forma de pago (saldo/QR, efectivo, recargas en línea), recargas, reembolsos, viajes realizados y cancelados, pasajeros por categoría, vehículos por tipo, ocupación promedio, horas pico, serie por día y comparación con periodo anterior. Validación Zod y pruebas unitarias ≥ 80 %. |
| Pantalla `/admin/reportes` con KPIs, gráficas SVG propias accesibles (barras por día, barras por hora, barras apiladas por forma de pago + tablas equivalentes para lectores de pantalla), filtros y tabla de detalle | Solo en prototipo (`AdminReportes.dc.html`) | Crear pantalla completa sin dependencias nuevas, respetando tokens de marca y `@media print`. |
| Exportar CSV protegido (`GET /api/admin/reportes/export.csv`) | Solo en prototipo (`AdminReportes.dc.html`) | Crear ruta API delgada protegida con `requireApiRole("ADMIN", "SUPERADMIN")`, restringida al muelle del admin. |

## 7. Otras pantallas de administración (fuera de alcance visual de esta ronda; se conservan intactas y enlazadas)

| Pantalla | Ruta existente | Estado en esta ronda |
|---|---|---|
| Gestión de flota | `/admin/flota` y `/admin/flota/[id]` | Se conserva intacta y enlazada en el grupo **Gestión**. |
| Gestión de choferes | `/admin/choferes` y `/admin/choferes/[id]` | Se conserva intacta y enlazada en el grupo **Gestión**. |
| Tarifas con vigencia | `/admin/tarifas` | Se conserva intacta y enlazada en el grupo **Gestión**. |
| Revisión de descuentos | `/admin/descuentos` | Se conserva intacta y enlazada en el grupo **Gestión**. |
| Horario y avisos | `/admin/avisos` | Se conserva intacta y enlazada en el grupo **Gestión** (con nombre de enlace `"Avisos"` para compatibilidad con pruebas). |
| Mapa en vivo | `/admin/mapa` | Se conserva intacta y enlazada en el grupo **Análisis**. |
