# CLAUDE.md — Paso de Lanchas Coatzacoalcos ⇄ Villa Allende

> Archivo vivo. Describe **cómo trabajamos**, el **estado actual**, la **bitácora de cambios** y los **errores encontrados**.
> Actualízalo en cada cambio relevante (en el mismo pull request). Para la historia completa del proyecto, lee primero
> [docs/CONTEXTO_PROYECTO.md](docs/CONTEXTO_PROYECTO.md).

## Equipo (5 integrantes)

| Integrante | Lidera |
|---|---|
| Omar | Product Owner + Arquitectura |
| Pamela | Scrum Master + Requisitos |
| Diego | Frontend |
| José | UX/UI |
| Cova | Base de datos |

**Todos participan en todo:** cada quien toma historias completas (pantalla → lógica → BD → pruebas), el código lo revisa
alguien de otra área, programación en pareja al menos una vez por sprint, y backend/seguridad son compartidos
(Omar y Cova coordinan). Felipe ya no forma parte del equipo (desde 2026-11-08).

## Qué construimos (resumen)

Una **sola web app PWA** con 4 roles: **Pasajero**, **Chofer**, **Administrador** (opera el muelle: taquilla, operación, recargas, corte de caja y revisión de descuentos)
y **Superadministrador** (cuentas del personal, computadoras autorizadas, bitácora, flota, choferes, tarifas, avisos y horario, descuentos y reportes; mapa en vivo en ambos roles).
El celular del pasajero es su tarjeta: QR dinámico (TOTP) que funciona sin internet → el admin lo escanea → cobro + lugar
en la embarcación que carga en **ese muelle**. Hay **dos muelles con taquilla** (Coatzacoalcos y Villa Allende); las
embarcaciones **salen al llenarse**, cargan en ambos lados y alternan de muelle; puede haber fila de embarcaciones por muelle;
misma tarifa en ambos sentidos. El chofer inicia/termina el viaje y comparte su GPS en vivo; al terminar se abre la salida
de regreso. Flota ilimitada con estados; al pasajero solo se le muestran unidades activas.

## Documentación del equipo

Los documentos de planeación (Word) y los diagramas viven **en línea, en la carpeta compartida del equipo**, no en este
repositorio:
- 01 Planeación inicial v1.3 (investigación, alcance, arquitectura, plan por sprint e integrante; v1.3 actualiza el stack).
- 02 Flujo de trabajo en GitHub v1.1 (v1.1: repo público, revisión sin aprobación obligatoria en `develop`, CI real).
- 03 Requisitos funcionales v1.0 (127 RF, RF-001 a RF-127).
- Libro de diagramas (draw.io): modelo relacional v2.1 (Diagrama_ER-V2, 32 tablas) y entidad-relación final en
  notación Chen (Diagrama_ER-Final, 28 entidades). Las hojas Diagrama_ER-Chen y su copia son las versiones de trabajo
  del equipo con sus observaciones.
- Prototipo de pantallas (Claude Design): 6 iteraciones, 31 pantallas, cubre los 127 RF
  (abordaje, operación, dinero, cuenta, administración, superadministrador y casos especiales).

## Estado actual

- **Fase:** **Sprint 4 · Abordaje** (vencido el 25 de noviembre), con rezago de los sprints 2 y 3. La entrega final es el
  **sábado 28 de noviembre de 2026**. Tabla de issues por persona en
  [docs/MODULOS_Y_RESPONSABLES.md](docs/MODULOS_Y_RESPONSABLES.md); el estado al día está en los milestones de GitHub.
- **Cimientos (2026-11-12 a 2026-11-18):** organización `paso-de-lanchas` (repos `paso-de-lanchas-app` y `.github`),
  ramas `main`/`develop` protegidas, entorno Docker ([docs/ENTORNO_DESARROLLO.md](docs/ENTORNO_DESARROLLO.md)), base
  Next.js 16 con las 32 tablas en Prisma 7, CI y reparto de módulos.
- **Cuentas y seguridad:** login por rol (#7) con `requireRole` / `assertRole` / `requireApiRole`
  (`src/lib/auth/require-role.ts`, `src/proxy.ts`); bloqueo por intentos, computadoras autorizadas e inactividad (#9);
  registro con verificación de correo (#6); recuperar y cambiar contraseña (#8); cuentas del personal (#41,
  `/superadmin/personal`) y computadoras del muelle (#42, `/superadmin/computadoras`); cancelar cuenta (#17), perfil y
  aviso de privacidad (#16), descuentos Estudiante/INAPAM (#18).
- **Flota:** registrar y editar embarcaciones (#11) y cambiar su estado con historial en `/admin/flota/[id]` (#12).
- **Dinero:** tarifas con vigencia e historial en `/admin/tarifas` (#14); saldo, historial, recarga en efectivo,
  reembolsos y ajustes en `/admin/recargas` y `/pasajero/saldo` (#37, bitácora en la misma transacción).
- **Pasajero:** galería de vehículos (#40), información en vivo de muelles, horarios, tarifas y mis viajes (#48, #62), bandeja de notificaciones y preferencias (#74).
- **QR dinámico (#20):** el celular genera el código TOTP sin internet (`PL1.<credencial>.<código6>` y sufijo opcional
  `.V<uuidSinGuiones>` cuando el pasajero elige uno de sus vehículos para el transbordador); `verifyQr` verifica solo el
  TOTP y devuelve `userId`, `credentialId`, `timeStep` y (si viene) `vehicleId`, sin marcar el código como usado (eso lo
  hace el abordaje). `/pasajero/qr` guarda credencial, preferencia, vehículos y tarifas en IndexedDB (`qr:*`), muestra
  cuenta regresiva con barra suave, estado sin conexión y pasa automáticamente a `"¡Listo, abordaste!"` al detectar el
  escaneo (consulta `GET /api/pasajero/abordaje` cada 4 s). Una credencial revocada se renueva sola con internet; cerrar
  sesión borra `qr:*` del celular. Requiere `QR_SIGNING_SECRET` (ver Stack).
- **Escaneo del QR (#44):** `/admin/taquilla` (cámara con html5-qrcode o lector USB). Una sola transacción bloquea
  la salida que aborda en el muelle del admin (`SELECT … FOR UPDATE`), revisa cupo, valida si el QR trae vehículo que
  exista, esté activo y pertenezca al pasajero (sin preguntar al admin; el admin lo verifica a la vista en la
  confirmación), calcula la tarifa con la Strategy de #15, cobra del saldo, crea la venta y el abordaje con lugar
  consecutivo, credencial y paso de tiempo; si la salida se llena la cierra y pasa la siguiente de la fila. El pasajero
  ve su lugar en `/pasajero` (cada 5 s) y en vivo dentro de `/pasajero/qr` (cada 4 s).
- **Taquilla: venta y cancelación (#45):** venta de 1 a `max_tickets_per_sale` boletos en efectivo, con categorías
  vigentes, lugares consecutivos y código único por boleto; usa el mismo bloqueo de muelle/salida y control de cupo
  del QR. La cancelación pide motivo, marca el abordaje `CANCELLED`, libera el cupo y reembolsa a saldo o registra
  la salida de efectivo asociada al turno en la bitácora; no permite cancelar viajes iniciados o finalizados. La lista
  se limita a salidas activas/cerradas (máximo 100); el motivo tiene etiqueta accesible y el comprobante marca boletos
  cancelados y confirma la acción.
- **Mapa en vivo (#72):** `/pasajero/mapa` y `/admin/mapa` (el admin ve la ocupación) con MapLibre 6.18.0 y mapa de
  OpenStreetMap; se actualiza cada 7 s (`GET /api/mapa`, sin datos personales). La llegada se calcula con la distancia que
  falta y la velocidad, o con la duración típica del cruce si no hay señal reciente ("última ubicación hace…"). Mientras
  no exista el GPS del chofer (#49), `npm run dev:simular-viaje` simula una lancha cruzando.
- **En revisión (PRs abiertos):** tarifa vigente #15 (PR #50), fila y salidas #43 (PR #58), cancelar salida y regreso
  #46 (PR #59), horario e incidentes #47 (PR #60), choferes #13 (PR #66), componentes #19 (PR #54).
- **Permisos en GitHub (D26):** equipo `desarrollo` con escritura; en `develop` todo entra por PR con la CI en verde y
  **solo Omar aprueba y fusiona** (`.github/CODEOWNERS`).
- **Recarga en línea (#38):** Checkout Pro de prueba con el SDK oficial `mercadopago` 3.6.2; crea pagos pendientes
  idempotentes, valida la firma y consulta el pago en Mercado Pago antes de confirmar. El webhook acredita el monedero
  y registra la bitácora en una transacción; `/pasajero/saldo/recargar` muestra el estado consultado por el pasajero.
  En reintentos admite otro ID proveedor mientras el pago no esté aprobado; una aprobación adicional se registra como
  `DOUBLE_PAYMENT_REFUND_NEEDED` sin acreditar dos veces. PR #81 en revisión.
- **Viajes del chofer listos salvo "Terminar viaje" (issue #49, 2026-11-28):** el chofer ve sus embarcaciones, inicia el
  viaje (desde `BOARDING` cierra el abordaje en la misma transacción) y comparte su GPS mientras está "En tránsito"; el
  servidor rechaza puntos de salidas que no lo estén. El admin puede iniciar como respaldo y ve un aviso si un viaje
  supera `max_trip_minutes`. `finishTrip` y su prueba están hechos, pero **falta cablear el botón "Terminar viaje"** hasta
  que el #46 (`createReturnDeparture`) esté en `develop`: la Server Action debe armar
  `createFinishTrip(new PrismaTripRepository(prisma), createReturnDeparture(...))`.
- **Viajes del chofer listos (issue #49, 2026-11-29):** el chofer ve sus embarcaciones, inicia y termina el viaje y
  comparte su GPS mientras está "En tránsito". Terminar usa `createReturnDeparture` (#46) vía
  `composeFinishTrip` (`src/infrastructure/trips/`): cierra el viaje y encola la salida de regreso en una sola transacción.
  El admin puede iniciar y terminar como respaldo y ve un aviso si un viaje supera `max_trip_minutes`.
- **Rediseño del frontend (rama `feature/rediseno-frontend`, 2026-12-02):** aplicando las guías UI/UX Pro Max y Emil
  Kowalski (móvil primero, tokens del logo, Atkinson Hyperlegible + Space Grotesk, animaciones solo con
  `transform`/`opacity` y respeto a `prefers-reduced-motion`). Login con logo, panel de marca y `PasswordInput`
  (`9209ef7`); pantallas de cuenta con `AuthShell`, pantalla inicial con fondo de marca con parallax, botones con hover
  escalado, marquee del logo y `"Bienvenido a Paso de Lanchas"` letra por letra, skeletons de carga en toda la app
  (`src/components/ui/skeleton.tsx`), textos `"Coatzacoalcos y Villa Allende"` sin la flecha `⇄` y sistema de diseño en
  `design-system/paso-de-lanchas/MASTER.md` (`5934821`); inicio del pasajero (`/pasajero`) con tarjeta `"Tu saldo"`,
  botón `"Mostrar mi QR"`, avisos del servicio con ícono ilustrado en BD (`announcement_icon`) y parpadeo cada 5 min,
  mapa en vivo incrustado y girado al rumbo de la ruta (≈ 37°) con trazo real de OpenStreetMap y popup por embarcación,
  tablero `"Muelles ahora"`, 3 accesos rápidos, apartado dedicado `/pasajero/notificaciones`, nueva barra inferior de 6
  ítems (Inicio, QR, Vehículos, Saldo, Notificaciones solo con la campana e insignia en vivo, y Cuenta), seed actualizado con capacidades
  confirmadas y script `npm run dev:demo`; íconos SVG de vehículos por tipo y color (`vehicle-appearance.ts`,
  `VehicleIcon`) integrados en `/pasajero/vehiculos`, `/pasajero/qr`, confirmación de abordaje y taquilla; pantallas
  `/pasajero/vehiculos`, `/pasajero/saldo` (con filtros por tipo y filas expandibles) y `/pasajero/saldo/recargar`
  (montos rápidos, pago real en Checkout Pro y vistas de regreso) rediseñadas.
- **Rediseño de administración — parte 1: operación diaria y Reportes #75 (2026-12-03):** marco de administración
  (`src/app/admin/layout.tsx`, `admin-nav.tsx`) con barra superior azul marino, insignia de muelle, computadora
  autorizada y navegación agrupada (Operación diaria · Gestión · Análisis); tablero operativo del turno en `/admin`;
  taquilla (`/admin/taquilla`) con escaneo rápido sin animaciones lentas, venta en efectivo por contadores con cálculo
  de cambio e impresión de boletos y cancelación de abordajes conservada; operación del muelle (`/admin/operacion`) y
  lista de pasajeros (`/admin/operacion/[id]`) con filtros, teléfono enmascarado, `VehicleIcon`, impresión y exportación
  CSV protegida (`GET /api/admin/salidas/[id]/pasajeros.csv`); recargas (`/admin/recargas`) con búsqueda por correo,
  celular o QR, montos rápidos, cambio, ajustes y últimas recargas del turno; corte de caja (`/admin/caja`) con conteo
  declarado, diferencia y nota persistidos en BD (migración `20261203120000_conteo_corte_de_caja`), movimientos del
  turno y CSV; módulo completo de **Reportes (#75)** en `/admin/reportes` (dominio, caso de uso con RBAC por muelle,
  agregaciones SQL en hora de México, gráficas SVG accesibles con tablas equivalentes y `GET /api/admin/reportes/export.csv`).
  Inventario de pantallas en `docs/rediseno/admin-inventario.md`.
- **Rediseño de administración — parte 2: gestión del muelle y arqueo ciego (2026-12-03):** arqueo ciego en
  `/admin/caja` (campo de efectivo contado vacío, sin revelar el efectivo esperado ni montos de movimientos antes de
  declarar el conteo; `evaluateBlindCount` en `src/application/cash/cash-desk.ts` cierra directo si cuadra o devuelve
  esperado/faltante/sobrante exigiendo nota obligatoria; `/api/admin/caja/corte.csv` solo exporta turnos cerrados);
  gestión de flota (`/admin/flota`, `/admin/flota/nueva`, `/admin/flota/[id]`) con `VesselIcon`, KPIs por estado,
  chofer asignado, estado en operación y regla que impide sacar de servicio o poner en mantenimiento una embarcación en
  tránsito; choferes (`/admin/choferes` y `/admin/choferes/[id]`) con indicador «En viaje ahora», viajes de hoy e
  historial de últimos viajes; tarifas (`/admin/tarifas`) con fecha de inicio programable, confirmación Antes → Después
  y autor en historial; descuentos (`/admin/descuentos`) con vista maestro-detalle, filtros (pendientes, aprobados
  vigentes, por vencer en ≤ 30 días, rechazados/vencidos), accesos rápidos de vigencia y bitácora transaccional; horario
  semanal por muelle (`update-service-hours`, `set-service-suspension`) unificado con avisos a pasajeros en
  `/admin/avisos` conservando el selector de íconos de clima y la compatibilidad con `avisos.spec.ts`; y mapa en vivo
  del admin (`/admin/mapa`) en 2 columnas con lista lateral, ocupación, chofer y alerta cuando un viaje supera
  `max_trip_minutes`.
- **Correo real con Brevo y arranque seguro de producción (2026-12-03):** envío SMTP endurecido en
  `src/infrastructure/auth/smtp-mailer.ts` y `src/lib/env.ts` (validación diferida al enviar para no romper `next build`,
  STARTTLS en 587, `secure` en 465, timeouts de 10 s y logs sin contraseñas ni contenido); fallos de envío en registro y
  recuperación muestran mensaje claro sin revelar correos existentes, y en avisos de contraseña cambiada no deshacen la
  operación; script `npm run correo:prueba` y script `npm run prod:arranque` (`scripts/prod-setup.ts`, lógica pura en
  `src/lib/prod-setup.ts` y catálogos compartidos en `prisma/catalog-data.ts`) para diagnosticar Neon, cargar catálogos,
  crear el superadmin inicial, aprobar su primera computadora y retirar cuentas `@pasolanchas.test`.
- **Rediseño del chofer (`/chofer`, 2026-12-04):** interfaz móvil de alto contraste para uso al sol y con guantes
  (botones principales ≥ 64 px, `tabular-nums`, sin interacciones dependientes de hover). «Mis embarcaciones» con
  `VesselIcon`, estado de embarcaciones activas/inactivas, ocupación de pasajeros y vehículos en transbordador,
  confirmación antes de iniciar con lugares libres, actualización periódica cada 10 s (`GET /api/chofer/embarcaciones`
  con `requireApiRole("DRIVER")`) y sección colapsable «Mis viajes de hoy» en hora de México (`listDriverTodayTrips`);
  vista «Viaje en tránsito» con cronómetro real `mm:ss`, `TripTracker` rediseñado (último envío hace N s, sin señal,
  permiso denegado, cola sin conexión y Wake Lock), mini mapa SVG ligero sobre el trazo real de `crossing-route.ts` con
  progreso del cruce (`crossing-progress.ts`, cero datos extra), alerta si supera `max_trip_minutes` y confirmación de
  «Terminar viaje» con advertencia si el cruce es mucho más corto que `crossing_minutes`; vista «Viaje terminado» con
  resumen real de duración, pasajeros y salida de regreso. Inventario en `docs/rediseno/chofer-inventario.md`.
- **Rediseño de superadministración (`/superadmin`, 2026-12-04):** marco propio con barra superior morada (`--super: #3B2A5C`),
  computadora actual, navegación `Inicio · Cuentas · Computadoras · Bitácora` e inicio accionable con alertas de solicitudes
  pendientes, cuentas bloqueadas, accesos fallidos recientes, últimos eventos de bitácora y accesos a las vistas de
  `/admin` permitidas por RBAC (`reportes`, `flota`, `choferes`). **Invitación por enlace de un solo uso** en cuentas del
  personal (sin enviar contraseñas por correo: 48 h al crear cuenta y 30 min al restablecer reutilizando `auth_tokens` y
  `/recuperar/[token]`; estado «Pendiente de primer acceso» y respaldo automático con contraseña temporal en pantalla una
  sola vez si falla el correo). Computadoras autorizadas en una sola vista (solicitudes pendientes destacadas en ámbar con
  resumen seguro de navegador/sistema `authorized_devices.client_info`, migración `20261204120000_info_navegador_computadora`,
  y tabla de registradas con filtros por muelle/estado, renombrado y revocación con confirmación). Bitácora de auditoría con
  chips por categoría (`auditActionCategory`), detalle legible + JSON saneado expandible, columna «Equipo» y exportación CSV
  protegida (`GET /api/superadmin/bitacora/export.csv` con `csvCell`). Inventario en `docs/rediseno/superadmin-inventario.md`.
- **Seguridad, reglas de negocio y archivos (2026-12-04):**
  - Validación Zod unificada de lista blanca en `src/domain/shared/validators.ts` (nombres, correos, celulares mexicanos,
    placas, montos, textos sin control ni HTML, fechas, UUID, rangos y contraseñas) aplicada en Server Actions, rutas API,
    casos de uso, `searchParams` y atributos HTML; inventario en `docs/rediseno/validaciones.md`.
  - Regla de **un solo boleto con descuento por viaje en curso** (`src/domain/boarding/discount-eligibility.ts`), aplicada
    dentro de la transacción de `boardWithQr` bloqueando la fila del pasajero (`SELECT … FOR UPDATE`) para impedir dos
    descuentos simultáneos y avisando tanto en taquilla como en `"¡Listo, abordaste!"`.
  - Almacenamiento privado real con **`@vercel/blob` 2.9.0** (`access: "private"`, puerto `FileStorage` + `VercelBlobStorage`
    y `LocalFileStorage` en `uploads/` solo fuera de producción), validación por **magic bytes** (JPEG/PNG/WebP, máx. 5 MB),
    credenciales servidas por `/api/admin/descuentos/[id]/credencial` (dueño, admin y superadmin), fotos de vehículo por
    `/api/vehiculos/[id]/foto` (sin campo de URL, con borrado del archivo anterior) y foto de perfil habilitada en
    `/pasajero/cuenta` (`/api/pasajero/perfil/foto` y avatar en `/pasajero`).
  - Mercado Pago listo para producción con `MP_MODE` (`"sandbox"` | `"production"`, por defecto `"sandbox"`): valida que el
    prefijo del token coincida (`TEST-` vs `APP_USR-`) y usa `sandbox_init_point` o `init_point` sin exponer credenciales.
  - Verificación de correo directa: `/verificar-correo?token=…` confirma en servidor y redirige sin el token a
    `/login?verificacion=…` mostrando el aviso justo arriba de `"Iniciar sesión"`.
  - Diálogo accesible `ConfirmDialog` (`src/components/ui/confirm-dialog.tsx`) sobre `<dialog>` nativo en todos los
    `"Cerrar sesión"`, `"Cambiar contraseña"` y `"Restablecer contraseña"` del superadministrador.
  - Sesión del personal (`ADMIN`, `SUPERADMIN`, `DRIVER`): cookie de sesión del navegador (sin `expires`/`maxAge`); el
    pasajero conserva su cookie persistente de 30 días y la computadora autorizada conserva su cookie de 400 días.
- **Ronda B de rediseño del pasajero (2026-12-04):**
  - Barra de progreso del QR (`/pasajero/qr`) con ola de agua animada (`.qr-wave` solo con `transform: translateX`,
    `role="progressbar"` y cambio a tono ámbar sin parpadeo cuando faltan ≤ 5 s; quieta en `prefers-reduced-motion`).
  - Personalidad marítima con `BoatButton`/`BoatLink` (`src/components/ui/boat-button.tsx`, silueta de casco de lancha
    con proa a la derecha, línea de flotación, anillo de foco sin recorte y balanceo de 120 ms al presionar) usado en
    `SubmitButton` y `"Mostrar mi QR"`.
  - Validación en vivo con `useFormValidity` (`src/components/forms/use-form-validity.ts`): `SubmitButton` deshabilitado
    y en gris con texto de ayuda (`aria-describedby`) hasta que los campos obligatorios cumplan los atributos HTML
    equivalentes a Zod en login, registro, recuperar, restablecer, cambiar contraseña, vehículos y datos personales de
    Mi cuenta.
  - Inicio del pasajero (`/pasajero`): avatar y saludo `"Hola, {nombre}"` como un solo enlace `"Ir a Mi cuenta"`,
    retiro del pie `"Acciones de cuenta"` y nueva sección `"Seguridad"` con `"Cambiar contraseña"` en `/pasajero/cuenta`.
  - Campana de notificaciones (`src/app/pasajero/notification-bell.tsx`) arriba a la derecha en los encabezados de las
    pantallas principales del pasajero (`PassengerPageHeader`) y nueva barra inferior de 5 ítems (`Inicio · Vehículos ·
    QR · Saldo · Cuenta`) con **QR elevado al centro** (`featured: true` en `BottomNav`).
  - Mapa en vivo incrustado con botón `"Ampliar mapa"` (`Maximize2`, 44 px) que abre un `<dialog>` nativo centrado
    (`92vw × 80dvh`, máx. 960 px, fondo desenfocado, `map.resize()`, cierre con Esc/clic fuera y retorno de foco).
  - Catálogo puro de marcas y modelos en México 2015–2026 (`src/domain/vehicles/vehicle-catalog.ts`) con 10 carrocerías
    ilustradas en SVG plano sin logotipos (`VehicleIcon`), combobox accesible con búsqueda y opción libre
    (`CatalogCombobox`) en el formulario de vehículos y uso de `bodyStyleFor` en galería, QR y `"¡Listo, abordaste!"`.
- **Superadministración con gestión y análisis — bloque 1 (2026-12-05):** separación progresiva de roles (el
  administrador se enfoca en la operación diaria y el superadministrador toma gestión y análisis). Alcance CSS
  `.theme-super` en `src/app/globals.css` (`--brand: #3b2a5c`, `--brand-hover: #2d1f48`, `--brand-accent: #5b4590`,
  contraste > 7:1) para re-tematizar pantallas sin duplicar vistas; componente compartido `SideNav`
  (`src/components/navigation/side-nav.tsx`, `tone="brand" | "super"`) usado por `AdminNav` y `SuperadminNav` con
  barra lateral agrupada en escritorio (`Inicio · Gestión · Análisis · Sistema`) y barra desplazable en tablet/móvil;
  traslado de **Flota** (`/superadmin/flota`), **Choferes** (`/superadmin/choferes`) y **Reportes**
  (`/superadmin/reportes`, `GET /api/superadmin/reportes/export.csv`) a solo `SUPERADMIN` con redirecciones
  permanentes en `next.config.ts` desde `/admin/{flota,choferes,reportes}/:path*`; **Mapa en vivo** compartido vía
  `StaffLiveMapView` (`src/components/live-map/staff-live-map-view.tsx`) en `/admin/mapa` (`ADMIN`) y
  `/superadmin/mapa` (`SUPERADMIN`).
- **Superadministración con gestión y análisis — bloque 2 (2026-12-05):** traslado de **Tarifas** (`/superadmin/tarifas`)
  y **Avisos y horario** (`/superadmin/avisos` con selector de muelle `?muelle=` para horario semanal, suspensión y
  servicio extraordinario, y selector de destino «General» o cualquier muelle para avisos) a rol exclusivo `SUPERADMIN`
  con redirecciones permanentes en `next.config.ts` desde `/admin/{tarifas,avisos}/:path*`. Casos de uso de avisos y
  horarios ampliados con `actorRole: "ADMIN" | "SUPERADMIN"` (verificando existencia del muelle vía `dockExists` en
  `ScheduleRepository` / `listDocks` en `AnnouncementRepository`). **Descuentos** compartido vía `DiscountReviewView`
  (`src/components/discounts/`) en `/admin/descuentos` (`ADMIN`) y `/superadmin/descuentos` (`SUPERADMIN`) con búsqueda
  en servidor por nombre o correo (`?q=`, 2–80 caracteres con `shortTextSchema`, insensible a mayúsculas en Prisma).
  Navegación final del admin: `Inicio · Operación diaria (Taquilla, Operación, Recargas, Corte de caja) · Gestión
  (Descuentos) · Análisis (Mapa en vivo)`. Tablero `/superadmin` con accesos a Tarifas, Descuentos (con conteo de
  pendientes) y Avisos y horario.
- **PWA instalable y modo sin conexión (issue #76, Diego; integrada el 2026-12-06):** manifiesto que abre en
  `/pasajero` e íconos generados del logo oficial (`public/icons/`). El service worker (Serwist 9.6.0 con
  `@serwist/turbopack`, solo en producción) **no guarda páginas, datos de React ni `/api`**: precarga solo archivos
  estáticos, íconos y `/~offline` (lista permitida en `src/lib/pwa/cache-rules.ts`). Las páginas del pasajero pasan por
  una regla `NetworkOnly` que no guarda nada y solo existe para que, si la red falla, se muestre `/~offline`: primero el
  QR (con nombre, categoría y tarifa de `qr:meta:<usuario>`), luego saldo, los 5 movimientos más recientes y viajes,
  leídos de IndexedDB (`src/lib/offline-storage.ts`, claves `snap:*`); al volver la conexión se recarga sola. Los datos se
  borran al cerrar sesión y también al llegar a `/login` (sesión vencida). Para probarlo: `npm run build && npm run start`
  en Chrome (el navegador integrado de la app de Claude no registra service workers).
- **Validaciones, fotos y pasajero — ronda 1 (2026-12-06):** constantes HTML derivadas de `validators.ts` en
  `src/domain/shared/input-limits.ts` + `PhoneInput` (solo dígitos al escribir y normalización al pegar) aplicadas en
  todos los formularios (placas 3–10, celulares 10 dígitos, nombres 2–80, capacidades 1–500 / 0–200, montos, motivos);
  subida de fotografías por archivo privado (magic bytes JPEG/PNG/WebP ≤ 5 MB, sin URL externa) para embarcaciones
  (`/api/superadmin/flota/[id]/foto`) y choferes (`/api/superadmin/choferes/[id]/foto`) con bitácora transaccional;
  en `/pasajero/descuento`, el pasajero puede cambiar foto o retirar su solicitud `PENDING` (con `ConfirmDialog`,
  protección de concurrencia `status: "PENDING"` y bitácora); mapa ampliado (`live-map.tsx`) ya no se reinicia ni duplica
  el polling cada 7 s; transbordadores prellenan 40 pasajeros y Automóvil 15 / Camioneta 15 / Motocicleta 10 / Bicicleta
  10 (`src/domain/fleet/default-capacities.ts` y `prisma/seed.ts`); y el pasajero ve `"En camino a {destino}"` y la
  pantalla/tarjeta `"¡Llegaste a {destino}!"` al terminar el viaje (durante 30 min o hasta presionar `"Listo"`, dejando
  de consultar al finalizar).
- **Filas por tipo y confirmaciones del chofer — ronda 2 (2026-12-06):** ADR `docs/adr/0003-filas-por-tipo-y-confirmaciones.md`
  y migración `20261206120000_filas_por_tipo_y_confirmaciones` (`departures.vessel_kind`, `arrival_confirmed_at/by`,
  `start_requested_at/by`, índice único parcial `departures_one_boarding_per_dock_kind` y `CHECK`
  `departures_confirmed_before_boarding`). Cada muelle opera filas y abordajes separados para **Lancha** y
  **Transbordador** simultáneamente. El chofer declara su muelle (`declareDriverDock`, incluso fuera de horario o en
  vuelta vacía cancelando su turno anterior), y el regreso de `createReturnDeparture` nace `QUEUED` sin confirmar; el
  admin del muelle de origen confirma (`confirmArrival`) o rechaza (`rejectArrival`) la llegada antes de poder abordar.
  Iniciar viaje requiere solicitud del chofer (`requestTripStart` / `cancelTripStartRequest`) y confirmación del admin
  (`startTrip`, con rechazo motivado `rejectTripStart` visible al chofer); confirmar llegada, abrir abordaje, solicitar
  salida y confirmar salida se bloquean con `SERVICE_CLOSED` si el muelle está cerrado según `evaluateServiceOpen`.
  En `/admin/taquilla`, selector segmentado **Lancha | Transbordador** (`?tipo=lancha|transbordador`) y rechazo sin
  cobro (`VEHICLE_NOT_ALLOWED_ON_BOAT`) al escanear QR con vehículo en modo Lancha. En `/admin/operacion`, sección
  destacada **"Por confirmar"** con auto-actualización cada 7 s, dos paneles (Lanchas / Transbordador) y aviso de
  pendientes en `/admin`.
- **Área del administrador (ADR 0004, 2026-12-07):** el rol `ADMIN` tiene un área opcional `vessel_scope` en `users`
  y en `authorized_devices` (migración `20261207120000_area_del_administrador`; `NULL` = General, opera ambos tipos).
  Un admin de **Lanchas** o de **Transbordador** solo entra en una computadora compatible (`WRONG_AREA`), y
  `getCurrentStaffPost` da el área efectiva (`src/domain/auth/staff-area.ts`). Taquilla sin selector de tipo, un solo
  panel en `/admin/operacion` y conteos filtrados en `/admin`; cada acción verifica el área en servidor (`OUT_OF_AREA`,
  `src/app/admin/operacion/area-guard.ts`). El superadmin asigna el área al crear o editar administradores y al aprobar
  o editar computadoras (cierra sesiones y deja bitácora). Recargas y corte de caja sin cambios (el turno ya es por
  computadora). Cuentas de ejemplo: `admin.coa.lanchas` y `admin.coa.transbordador`.
- **Flota, choferes, recargas y navegación (ADR 0005, 2026-12-07):** el transbordador cuenta **espacios compartidos**
  (`vehicle_types.space`: autos y camionetas = 15 en total, motos y bicicletas = 10 en total; tablas
  `vessel_vehicle_space_capacity` y `departure_vehicle_space_capacity`, migración
  `20261207130000_espacios_vehiculos_y_embarcacion_en_uso`). Códigos de flota con patrón fijo `L-NN` / `T-NN` elegidos de
  una lista de libres (`src/domain/fleet/vessel-code.ts`). El chofer elige **una embarcación en uso**
  (`vessel_drivers.active_since`, índices únicos: un chofer, una embarcación) con «Usar esta embarcación» / «Dejar de
  usar»; cambiarla estando en fila cancela su lugar; varios choferes pueden tener acceso a la misma, pero solo uno la usa.
  Visor ampliado con zoom de la credencial de descuento (`credential-image-viewer.tsx`), recarga mínima de $1
  (`topup_min`) y botón «atrás» en el inicio de cada rol que pregunta «¿Quieres cerrar sesión?» (`HomeBackGuard`); el
  login ya no queda en el historial (`RedirectType.replace`).
- **Formularios, fotos y mapa ampliado (2026-12-08):** las fotos se reducen en el navegador antes de subirlas
  (`src/lib/images/prepare-image.ts` + `ImageFileInput`: máx. 1600 px en JPEG; si no se puede reducir y pasa de 5 MB
  se explica el peso) y `experimental.serverActions.bodySizeLimit` sube a `4mb` en `next.config.ts` (antes las fotos
  de cámara rebasaban el 1 MB de las Server Actions y la página fallaba). El color de vehículos y embarcaciones se
  elige de una lista (`COLOR_OPTIONS` en `vehicle-appearance.ts`, `ColorSelect`) validada en servidor. `useFormValidation`
  calcula la validez fuera del evento `input` (corrige la letra perdida de las placas) y `SubmitButton` lista los motivos
  (`form-issues.ts`: «Falta color.», «Placas: solo letras, números y guiones…»). Marca y modelo con lista blanca de
  caracteres (`productNameSchema`), etiqueta de lista de espera con `shortTextSchema`, y botón «Ampliar mapa» también en
  `/admin/mapa` y `/superadmin/mapa` (`expandable` en `LiveMap`).
- **Solicitudes de servicio entre muelles, salida cancelada y fila del pasajero (ADR 0006, 2026-12-08):** el admin de un
  muelle ya no suspende ni abre servicio extraordinario por su cuenta: desde `/admin/operacion` («Servicio del muelle»)
  envía una solicitud (`dock_service_requests`, migración `20261208120000_solicitudes_de_servicio_entre_muelles`, una
  pendiente por muelle) que el admin del otro muelle acepta o rechaza con motivo («Solicitudes recibidas», conteo en
  `/admin`); al aceptar se aplica a **ambos muelles** en una transacción con `SELECT … FOR UPDATE` y bitácora. El
  superadmin suspende, reanuda y abre servicio extraordinario de forma **general** en `/superadmin/avisos`
  (`applyGlobalServiceChange`, cancela pendientes del mismo tipo). Cancelar una salida cancela también cualquier otra
  salida activa de esa embarcación y no crea ninguna nueva: el chofer ve un aviso ámbar y vuelve a declarar su muelle.
  En «Muelles ahora» el pasajero ve las embarcaciones **en fila** por tipo con hora estimada de salida
  (`estimateQueueDepartures` en `src/domain/passenger-info/eta.ts`, «Servicio cerrado/suspendido» si aplica).
- **QR con varios boletos (ADR 0007, 2026-12-08):** al escanear, la taquilla muestra una vista previa sin cobrar
  (`previewQrBoarding`) con contador **1–5 boletos** (`MAX_QR_TICKETS`, limitado por lugares libres), desglose titular /
  acompañantes, total y saldo después; «Cobrar N boletos» (Enter) o «Cancelar» (Esc). `boardWithQr` cobra todo del saldo
  del titular en **una venta y un cargo** dentro de la misma transacción; el descuento solo aplica al titular y los
  acompañantes pagan `GENERAL` (Lancha) o `PEDESTRIAN` (Transbordador), con `passenger_id` nulo, `ticket_code` propio e
  impresión. Casilla «Mostró credencial en taquilla» (solo Lancha, si no hay descuento vigente en la app) para cobrar
  Estudiante/INAPAM al titular respetando un descuento por viaje en curso. Cancelar un boleto de acompañante reembolsa
  al titular (`COALESCE(b.passenger_id, s.passenger_id)`); en la lista de pasajeros aparece como «Acompañante de …» y el
  pasajero ve «3 boletos · lugares 12, 13 y 14».
- **Notificaciones push y de operación (ADR 0008, 2026-12-08):** el pasajero recibe en su bandeja **y como Web Push**
  (`web-push` 4.0.0, `WebPushSender`, envío con `after()` fuera de la respuesta, limpieza de suscripciones 404/410) los
  avisos, suspensiones, reanudaciones, servicio extraordinario, cambios de tarifa y de horario (`createNotifyPassengers`);
  también recargas (efectivo y en línea), reembolsos por salida o boleto cancelado e incidentes
  (`createPushPersonalNotifications`). Lo activa en `/pasajero/cuenta` o la tarjeta de `/pasajero/notificaciones`
  (`PushToggle`; en iPhone solo con la app instalada) y se desactiva al cerrar sesión. Requiere `VAPID_PUBLIC_KEY`,
  `VAPID_PRIVATE_KEY` y `VAPID_SUBJECT` (`mailto:`/`https://`); sin ellas o con un sujeto inválido solo no se envía
  push. La llave pública se entrega por `GET /api/push/llave-publica`. El admin ve las solicitudes de operación por
  confirmar (llegadas, salidas y solicitudes entre muelles, filtradas por muelle y área) con insignia amarilla junto a
  «Operación», campana arriba a la derecha (excepto en taquilla) y cuadro «Notificaciones» en `/admin/taquilla`
  (`GET /api/admin/notificaciones`, consulta cada 7 s).

- **Ronda de abordaje — parte 1 (2026-12-09):** QR con selector «Lancha | Transbordador» y opción «Voy a pie (sin
  vehículo)» en transbordador (preferencias viejas `PEDESTRIAN`/`VEHICLE` se normalizan en `qr-storage.ts`); el QR y el
  aviso del inicio consultan siempre el abordaje (`passengerBoardingPollMs`), también tras un viaje terminado;
  bicicletas sin placas (`vehicle_types.requires_plate`, `vehicles.plate` opcional, migración
  `20261209120000_bicicleta_sin_placas`); `ScrollTable` (`src/components/ui/scroll-table.tsx`) con encabezado fijo en
  las tablas anchas del superadmin.
- **Ronda de abordaje — parte 2: reabrir abordaje (ADR 0009, 2026-12-09):** el admin del muelle reabre una salida
  `BOARDING_CLOSED` (Lancha o Transbordador) si no ha zarpado, tiene lugares y el muelle está en servicio
  (`reopenBoarding`, regla pura `assessReopenBoarding`). Si otra del mismo muelle y tipo ya aborda **sin pasajeros**,
  regresa a la fila en la posición 1; **con pasajeros** se rechaza (`NEXT_BOARDING_HAS_PASSENGERS`). Una transacción con
  bloqueos, control de `version` y bitácora (`DEPARTURE_BOARDING_REOPENED`, `DEPARTURE_BOARDING_RETURNED_TO_QUEUE`); se
  borra la solicitud de salida del chofer. En «Viajes del muelle»: «Reabrir abordaje» (azul, sin confirmación) y
  «Cancelar» (lleva a `/admin/operacion/{id}?cancelar=1` con el motivo enfocado).
- **Ronda de abordaje — parte 3: cancelación del pasajero, asiento libre y varios viajes (ADR 0010, 2026-12-09, solo
  lancha):** el pasajero cancela N boletos de su compra con QR (`cancelMyTickets`, más baratos primero): con la salida
  abordando se reembolsa a su saldo; con el abordaje cerrado, sin reembolso. El chofer avisa «asiento libre»
  (`departures.seat_release_requested_at/by`, migración `20261209130000_asiento_libre_del_chofer`) y el admin lo confirma
  reabriendo (`reopenBoardingInTx`) o lo rechaza con motivo. El pasajero ve todos sus viajes en curso
  (`findActivePassengerTrips`, «Tus viajes en curso»), puede volver a mostrar su QR tras la confirmación y el descuento
  sigue sin aplicar a dos abordajes a la vez.
- **Ronda de abordaje — parte 4: boletos apartados en la siguiente lancha (ADR 0011, 2026-12-09, solo lancha):** si con
  QR piden más boletos que lugares libres, el excedente se cobra y se aparta en la **siguiente lancha en fila con llegada
  confirmada** (`splitTicketsAcrossDepartures`, venta apartada con acompañantes `GENERAL`, dos cargos en una sola
  transacción, bitácora `QR_BOARDING_RESERVED_NEXT`). Cancelar esa salida reembolsa al titular (también las que se
  cancelan de paso en `cancelOtherActiveDeparturesForVessel`); el chofer no puede soltar una lancha con apartados
  (`DEPARTURE_HAS_RESERVATIONS`). El pasajero ve «Lugar apartado en …» y puede cancelarlo con reembolso.
- **QR completo (issue #39, 2026-12-09):** la taquilla muestra el motivo concreto del rechazo después de «QR no válido.»:
  vencido, alterado, no es de Paso de Lanchas, sesión cerrada (credencial revocada) o ya usado (mismo código antes de
  cobrar o por el índice `boardings_qr_credential_id_qr_time_step_key`). `verifyQr` devuelve
  `{ valid: false, reason }` y la bitácora `BOARDING_QR_REJECTED` guarda el motivo real. «Cerrar sesión en todos mis
  dispositivos» en `/pasajero/cuenta` → Seguridad (`signOutEverywhere`): en una transacción borra sesiones y
  suscripciones push y revoca el QR, con bitácora `SIGNED_OUT_EVERYWHERE`; lleva a `/login?sesion=cerrada-todos`.
- **Salir de la fila con permiso y QR en Recargas (ADR 0012, 2026-12-10):** con la llegada confirmada, el chofer ya no
  suelta la embarcación ni cambia de muelle (`QUEUE_EXIT_REQUIRED`); pide «Solicitar salir de la fila»
  (`departures.queue_exit_requested_at/by`, migración `20261210120000_solicitud_salir_de_fila`) y el admin confirma
  (cancela la salida, reembolsa apartados y renumera la fila en una transacción) o rechaza con motivo, desde «Por
  confirmar» y sus notificaciones. Lector de cámara compartido `QrCameraScanner` (`src/components/qr/`) en taquilla y
  en `/admin/recargas` («Escanear QR»).
- **Lugares libres y QR otra vez en la misma salida (ADR 0013, 2026-12-10):** el lugar nuevo es el número libre más
  bajo entre abordajes activos (`lowestFreeSeats`; índice único parcial `WHERE status = 'BOARDED'`, migración
  `20261210130000_lugares_libres_reutilizables`); el cancelado conserva su número en el historial. En Lancha el pasajero
  puede volver a pasar su QR en la salida que aborda mientras sus boletos activos ahí no pasen de 5
  (`TICKET_LIMIT_REACHED`); con su lugar activo, los nuevos son acompañantes sin descuento. Sus compras de una salida
  se ven y se cancelan juntas.
- **Venta en efectivo con confirmación (2026-12-10):** «Revisar compra (N boletos)» muestra primero «Confirma la compra»
  con el desglose por categoría calculado en servidor (`previewTicketSaleAction` → `createPreviewTicketSale`, sin
  escribir ni abrir caja; desglose compartido `buildTicketOfficeBreakdown`), total, recibido y cambio; «Corregir»
  conserva los contadores. «Confirmar compra» cobra como antes y, si la tarifa cambió entre la vista previa y la
  confirmación, rechaza sin cobrar (`TICKET_SALE_TOTAL_CHANGED`).
- **Registro de devoluciones y cancelación en taquilla (ADR 0014, 2026-12-10):** cambiar una tarifa nunca alteró el
  historial (cada boleto guarda `amount_charged` y su `fare_id`). Ahora cada boleto cancelado guarda `cancelled_at`,
  `cancelled_by`, `refund_method` (`BALANCE`/`CASH`/`NONE`), `refunded_amount` y `refund_cash_shift_id` (migración
  `20261210140000_registro_de_devoluciones`, con `CHECK` y relleno del historial), escritos solo por
  `recordBoardingCancellation`. El efectivo devuelto sale del turno del admin que cancela (sin caja: pendiente de
  entregar). Corte de caja y reportes usan devoluciones reales por fecha de devolución (bruto, devoluciones, neto y
  cancelados sin devolución). En taquilla la cancelación sigue las reglas de la app: con devolución abordando o
  apartado, sin devolución con el abordaje cerrado, avisando el resultado antes de confirmar.
- **Ingreso por día con detalle (2026-12-10):** Reportes muestra la tabla «Ingreso por día» (más reciente arriba) y
  cada día abre su detalle (`/superadmin/reportes/dia/[fecha]`): pestaña Boletos con una fila por compra (pasajero,
  lugares, categorías, forma de pago, cobrado, devuelto y cómo, neto, quién cobró y canceló; expandible por boleto) y
  pestaña Recargas; filtros y CSV por día. El admin lo ve en «Ingresos por día» (`/admin/ingresos`), solo su muelle y
  su área y sin recargas en línea (`getDayDetail` en `src/application/reports/day-detail.ts`, vista compartida
  `src/components/reports/`). Las listas con fecha muestran lo más nuevo arriba (Abordajes de la salida, Viajes del
  muelle, tablas de Reportes); las gráficas siguen de izquierda a derecha.
- **Cancelar en transbordador (ADR 0015, 2026-12-10):** regla única para transbordador en la app y en taquilla: solo
  mientras la salida está `BOARDING` y **sin reembolso** (aunque se haya pagado en efectivo; `refund_method = NONE`).
  `passengerCancellationPolicy` y `assessTicketOfficeCancellation` usan el tipo real de la salida; cancelar desde la
  app ahora libera también el espacio del vehículo. La lancha no cambia.
- **Transbordador con otro vehículo (ADR 0016, 2026-12-10):** como en lancha, el pasajero vuelve a pasar su QR en el
  transbordador que aborda hasta tener 5 boletos activos. Con otro de sus vehículos, el boleto nuevo va sin
  `passenger_id` pero con `vehicle_id` (lugar del conductor + 1 espacio de vehículo + tarifa del vehículo); a pie, todos
  son acompañantes `PEDESTRIAN`. Cada vehículo va una sola vez por salida (`VEHICLE_ALREADY_BOARDED` e índice único
  parcial `boardings_one_active_per_vehicle`, migración `20261210150000_un_vehiculo_por_salida`). La taquilla muestra
  «Vehículo extra» en la vista previa y en el boleto impreso.

## Stack (versiones instaladas)

- **Next.js 16.4** (App Router, `cacheComponents`) + **React 19** + **TypeScript 5**; **Tailwind CSS 4**.
  ⚠️ Next.js 16 cambió APIs (p. ej. `middleware` ahora es `proxy`): antes de usar una API, lee la guía en
  `node_modules/next/dist/docs/` (ver `AGENTS.md`).
- **PostgreSQL 17 + Prisma 7.10** (cliente generado en `src/generated/prisma`, adaptador `@prisma/adapter-pg`,
  configuración en `prisma.config.ts`). Prisma 7.10.1 está **fijado**: npm marca como "latest" la 8.0 RC, no actualizar.
- **Zod 4**, **@node-rs/argon2**, **otplib** (QR TOTP), **mercadopago 3.6.2** fijado (Checkout Pro),
  **@vercel/blob 2.9.0** (almacenamiento privado de credenciales, vehículos y fotos de perfil),
  **nodemailer 10.3** (correo SMTP), **web-push 4.0.0** (notificaciones push con VAPID), **html5-qrcode 2.3.8** (lector de cámara de la taquilla) y
  **maplibre-gl 6.18.0** (mapa en vivo; su worker se copia a `public/vendor/` antes de `dev` y `build`).
  Pendiente de instalar por su módulo: shadcn/ui (Diego/José).
- **PWA:** **Serwist 9.6.0** con `@serwist/turbopack` (el proyecto compila con Turbopack, no con webpack), versiones
  exactas en `package.json`. El service worker se sirve desde `src/app/serwist/[path]/route.ts` y se registra solo en
  producción. Íconos generados del logo oficial en `public/icons/`.
  **Login propio sin librería** (ADR 0002 aceptada): Argon2 + sesiones en la tabla `sessions`.
- Tiempo real por consultas periódicas (5–10 s). Hosting: **Vercel** + **Neon**. CI: **GitHub Actions**
  (`.github/workflows/ci.yml`).
- Pruebas: **Vitest 5** + **Playwright**. Calidad: ESLint 9 + Prettier (el Markdown no se formatea), Sentry.
- **Node 24 LTS** (`.node-version`, con fnm). Docker Desktop para los servicios locales.
- **`QR_SIGNING_SECRET`:** clave para cifrar los secretos TOTP del QR (mínimo 32 caracteres). Opcional en desarrollo,
  **obligatoria en producción** (`src/lib/env.ts`). Se genera con
  `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`. No cambiarla con credenciales ya
  emitidas: dejarían de poder descifrarse. Debe existir también en Vercel.
  

## Estructura (arquitectura limpia dentro de Next.js)

```
src/domain/<modulo>/          reglas puras (sin dependencias externas) + pruebas *.test.ts
src/application/<modulo>/     casos de uso (AbordarConQR, RecargarSaldo…) + puertos (interfaces)
src/infrastructure/<modulo>/  repositorios Prisma, pasarela de pagos, firma de QR
src/infrastructure/db/        cliente de Prisma compartido
src/app/                      páginas por rol (pasajero, chofer, admin, superadmin) + rutas API delgadas
src/components/               componentes compartidos (auth, brand, forms, navigation, ui/skeleton)
src/lib/env.ts                variables de entorno validadas con Zod
design-system/                sistema de diseño generado (paso-de-lanchas/MASTER.md)
prisma/                       schema.prisma, migraciones y seed.ts
tests/e2e, tests/integration  Playwright y pruebas contra la base de pruebas
docs/                         contexto, entorno, módulos, ADR y script SQL de consulta
```

## Reglas de trabajo (obligatorias)

1. **Calidad de ingeniería de software:** SOLID, DRY, KISS, YAGNI, Clean Code; las dependencias apuntan al dominio;
   patrones: Repository, Strategy (tarifas), State (viaje y embarcación), Adapter (pasarela), Factory, Unit of Work, DI.
2. **Seguridad por diseño:** OWASP Top 10; Argon2; RBAC verificado en servidor en cada operación; Zod en toda entrada;
   Prisma (consultas parametrizadas); HTTPS; secretos solo en `.env.local` (ignorado por `.gitignore`; en el repo solo
   `.env.example`); nunca manejar datos de tarjeta (pasarela + webhook firmado); bitácora de auditoría.
   Admin/chofer: sin registro público, computadoras autorizadas por el superadmin, bloqueo por intentos fallidos,
   sesiones que expiran. **No** se usa restricción por IP (decisión del equipo).
3. **Integridad de negocio:** escaneo de QR = **una sola transacción** (bloquear viaje → verificar cupo → cobrar →
   registrar abordaje); QR de un solo uso; **cero sobreventa** y **cero cobro doble**.
4. **Git:** `main` = producción, `develop` = integración (rama por defecto). Ramas de trabajo desde `develop`:
   `feature|fix|docs|chore|test/<issue>-descripcion`; urgencias en producción: `hotfix/<issue>-descripcion` desde `main`.
   Conventional Commits (tipo en inglés, descripción en español). Todo entra por pull request: hacia `develop` con
   revisión de alguien de otra área (comentarios) y **aprobación obligatoria de Omar** (`.github/CODEOWNERS`), CI en
   verde y **squash and merge**, que solo hace Omar (ver docs/MODULOS_Y_RESPONSABLES.md); de `develop` a `main` al cierre de sprint con 2 aprobaciones y
   **merge commit**, etiqueta `v0.N.0`. Guía: CONTRIBUTING.md del repo `.github`.
5. **Definición de Hecho:** código revisado, pruebas pasando (≥ 80 % en dominio/casos de uso), lint limpio,
   documentación + este archivo + `docs/CONTEXTO_PROYECTO.md` actualizados.
6. Decisiones de arquitectura importantes → ADR en `docs/adr/NNNN-titulo.md`.
7. Idioma: documentación en español; identificadores de código en inglés.

## Comandos

```
docker compose up -d       servicios locales (BD 5434, BD de pruebas 5435, Mailpit 8025); --profile tools: Adminer 8080
npm run dev                app en http://localhost:3000 (salud: /api/health)
npm run db:migrate         aplica/crea migraciones en la BD local (-- --name descripcion para crear una nueva)
npm run db:seed            datos de ejemplo (cuentas de prueba al inicio de prisma/seed.ts)
npm run dev:simular-viaje   simula una lancha cruzando (mapa en vivo); -- --terminar la detiene
npm run dev:demo            prepara escenario realista en desarrollo y simula GPS en vivo (Ctrl+C para parar)
npm run dev:aprobar-computadoras  autoriza en la BD local las computadoras pendientes (-- correo: solo las de esa cuenta)
npm run correo:prueba      envía un correo de prueba con la configuración SMTP actual (-- destino@correo.com)
npm run prod:arranque      arranque seguro de producción en Neon (estado, catalogos, superadmin, aprobar-computadora, retirar-cuentas-de-prueba)
npm run db:studio          ver/editar datos locales con Prisma Studio
npm run db:test:prepare    migra la BD de pruebas
npm run check              lint + tipos + pruebas (córrelo antes de cada PR)
npm run test:coverage      pruebas con cobertura (mínimo 80 % en domain/application)
npm run test:e2e           Playwright (primera vez: npx playwright install chromium)
npm run format             Prettier
npm run build && npm run start   probar la PWA y el modo sin conexión (en `npm run dev` el service worker no se registra)
```

## Bitácora de cambios

| Fecha | Autor | Cambio |
|---|---|---|
| 2026-11-08 | Omar (con Claude) | Sprint 0: investigación, documento de planeación v1.0, CLAUDE.md y CONTEXTO_PROYECTO.md |
| 2026-11-08 | Omar (con Claude) | Planeación v1.1: equipo de 5, una sola web app PWA, 4 roles, QR sin internet, recarga taquilla + en línea, GPS del chofer, stack simplificado, sin restricción por IP |
| 2026-11-08 | Omar (con Claude) | Planeación v1.2: operación en dos muelles, salida al llenarse, fila de embarcaciones, horario de servicio; plan detallado por sprint, integrante y tecnología |
| 2026-11-09 | Omar (con Claude) | Documento 02 «Flujo de trabajo en GitHub» v1.0 |
| 2026-11-09 | Omar (con Claude) | Documento 03 «Requisitos funcionales» v1.0: 127 RF en 19 módulos (Usuario/Sistema) |
| 2026-11-10 | Omar (con Claude) | Prototipo (iteraciones 1 y 2), modelo relacional (30 tablas) y entidad-relación Chen (26 entidades) |
| 2026-11-12 | Omar (con Claude) | Repos `paso-de-lanchas-app` y `.github`, ramas `main`/`develop` protegidas, plantillas y etiquetas |
| 2026-11-13 | Omar (con Claude) | Prototipo iteraciones 3 a 6 (dinero, cuenta, administración, superadministrador y casos especiales): 31 pantallas |
| 2026-11-13 | Equipo + Claude | ER final (Diagrama_ER-Final) con las observaciones del equipo: Venta (varios boletos en un cobro), Incidente y reasignación a lista de espera; relacional v2.1 con `sales` e `incidents` |
| 2026-11-17 | Omar (con Claude) | Entorno Docker y guía de instalación (PR #2); `develop` ya no exige aprobación (el equipo aún no participa) |
| 2026-11-17 | Omar (con Claude) | Base del proyecto: Next.js 16, Prisma 7 con las 32 tablas y reglas de integridad, seed, Vitest/Playwright, CI, pantallas temporales por rol, reparto de módulos y ADR 0002 (propuesta) |
| 2026-11-18 | Omar (con Claude) | PR #3 fusionado; sprint 2 planeado en GitHub: milestone (vence sáb 21 nov, 9 p. m.) y 17 issues con pasos de programación, asignados a los 5; guía de contribución actualizada |
| 2026-11-19 | José | Issue #16: componente de aviso de privacidad (LFPDPPP) y pantalla móvil Mi cuenta para consultar/editar perfil del pasajero (RF-014 y RF-015) |
| 2026-11-22 | Omar (con Claude) | Documentos Word actualizados: 01 Planeación v1.3 (Node 24, Next.js 16, Prisma 7, PostgreSQL 17, Neon sin Supabase, Docker, login en ADR 0002, proxy) y 02 Flujo de GitHub v1.1 (repo público, revisión sin aprobación obligatoria, CI real) |
| 2026-11-22 | Omar (con Claude) | Revisión de los PRs #22–#25; issue #27: índices únicos parciales (una asignación activa por chofer y embarcación, una solicitud de descuento pendiente por pasajero) |
| 2026-11-22 | Omar (con Claude) | ADR 0002 aceptada: login propio (Argon2 + sesiones en BD, `requireRole` en servidor); se descartan Auth.js y Better Auth (#5) |
| 2026-11-22 | Omar (con Claude) | Login por rol (#7): Argon2, sesiones en BD con hash del token y cookie HttpOnly, `requireRole`/`assertRole`/`requireApiRole`, `proxy.ts`, pantalla de login y cierre de sesión, bitácora; 40 pruebas unitarias y 10 de Playwright |
| 2026-11-22 | José | Issue #17 (revisión PR #32): cancelación de cuenta dentro de Mi cuenta verificando contraseña actual, borrado lógico y anonimización, revocación de QR, cierre de sesiones, limpieza de `auth_tokens` y `push_subscriptions`, lectura de saldo en transacción y auditoría `user` (RF-016) |
| 2026-11-22 | José | Issue #18 (revisión PR #25): solicitud y revisión de descuento Estudiante/INAPAM con sesiones reales (`requireRole`/`assertRole`/`requireApiRole`), bloqueo de revisión simultánea con `updateMany`, vigencia en hora de México y cabecera `X-Content-Type-Options: nosniff` (RF-019 y RF-020) |
| 2026-11-22 | Omar (con Claude) | Seguridad del personal (#9): bloqueo por intentos fallidos, computadoras autorizadas con cookie de dispositivo, cierre por inactividad, `dock_id` opcional en `authorized_devices`, script `dev:aprobar-computadoras` |
| 2026-11-22 | Omar (con Claude) | Registro de pasajero (#6): cuenta pendiente + monedero en $0 + enlace en una transacción, verificación de un solo uso, respuesta igual si el correo existe, correo por SMTP (nodemailer, Mailpit en local) |
| 2026-11-23 | Omar (con Claude) | Recuperar y cambiar contraseña (#8): enlace de 30 min de un solo uso (máx. 3 cada 30 min), cierre de sesiones, contraseña temporal obligatoria de cambiar (`requireRole`/`assertRole`), aviso por correo del cambio, `InputError` compartido, cuentas de prueba e2e con `globalSetup` |
| 2026-11-22 | José | Issue #16 (revisión PR #23): eliminar `userId` oculto del formulario y obtener sesión en servidor con `requireRole`/`assertRole` |
| 2026-11-23 | Omar (con Claude) | Permisos en GitHub (D26): equipo `desarrollo` con escritura, `.github/CODEOWNERS`, reglas de `develop` (PR obligatorio, CI en verde, aprobación de Omar); guía de contribución actualizada |
| 2026-11-23 | Cova | Issue #37: saldo e historial paginado, top-up en efectivo con límites configurables, ajustes/reembolsos auditados en la misma transacción, comprobante, caja automática en computadora autorizada y control de concurrencia optimista |
| 2026-11-23 | Cova | Tarifa vigente (#15): Factory y estrategias de dominio para lancha y transbordador, vigencia de tarifas al abordar y descuento aprobado vigente |
| 2026-11-22 | Cova | Tarifas (#14): dominio, cambio transaccional con vigencia e historial, validación de categorías/tipos, auditoría y página de administración protegida; se enlaza desde el panel admin |
| 2026-11-23 | José | Issue #40: galería de vehículos del pasajero con normalización de placas, tarifa vigente por tipo, borrado lógico, vistas `/pasajero/vehiculos` y endpoint `GET /api/pasajero/vehiculos` (RF-039 a RF-042) |
| 2026-11-23 | José | Issue #48: tablero en vivo de muelles con actualización cada 10 s (`GET /api/pasajero/muelles`), tiempos estimados de salida/llegada (`eta.ts`), horarios, tarifas vigentes (`crossing_minutes` en seed) e historial paginado de viajes (RF-082 a RF-087) |
| 2026-11-24 | José | Issue #62: formatear fechas de Mis viajes en `America/Mexico_City` (`format-trip-date.ts` con prueba unitaria) y mostrar lancha y transbordador en camino simultáneamente por muelle |
| 2026-11-24 | Omar (con Claude) | Cuentas del personal (#41): alta de admin/chofer con contraseña temporal de 12 caracteres (`crypto.randomInt`), desactivar con cierre de sesiones, reactivar, desbloquear y restablecer; nunca superadmins ni pasajeros; bitácora; `src/lib/mailer.ts` compartido; chofer `chofer.temporal` en el seed; ayudas e2e en `tests/e2e/auth-helpers.ts` |
| 2026-11-24 | Omar (con Claude) | Computadoras del muelle (#42): pantalla del superadmin para aprobar (nombre y muelle; la del admin no puede quedar de oficina), renombrar y revocar (borra sus sesiones); columna `authorized_devices.requested_at`; `dev:aprobar-computadoras -- correo` para que las pruebas en paralelo no se crucen |
| 2026-11-24 | Omar (con Claude) | Revisión de Cova a #55 y #56: cada cambio de cuentas del personal y de computadoras guarda su bitácora **en la misma transacción** (`ChangeAudit`, `auditLogData`); la acción de estado solo acepta DEACTIVATE/REACTIVATE; la computadora de un admin solo se aprueba para **su** muelle |
| 2026-11-24 | Diego (con Claude) | QR dinámico (#20): dominio `qr-payload` (`PL1.<credencial>.<código>`), cifrado AES-256-GCM del secreto TOTP con `QR_SIGNING_SECRET`, adaptador de otplib, casos de uso `issueQrCredential` y `verifyQr` (±1 paso, reloj inyectado), repositorio Prisma, ruta `POST /api/qr/credential` y pantalla `/pasajero/qr` con IndexedDB, contador y Wake Lock |
| 2026-11-25 | Diego (con Claude) | Revisión del QR (#20): botón "Mostrar mi QR" en el inicio del pasajero; `GET /api/qr/credential` y `isCredentialActiveForUser` para descartar una credencial revocada y pedir una nueva (solo con `active: false` explícito; sin red se conserva la guardada); `LogoutButton` ahora es componente de cliente y borra `qr:*` de IndexedDB (`src/lib/qr-storage.ts`) antes de cerrar sesión; reintento único si dos peticiones chocan con el índice `qr_credentials_one_active_per_user` (P2002); `createPrismaQrRepository(client)` acepta el cliente; prueba de integración del repositorio; `QR_SIGNING_SECRET` obligatoria en producción (`env.ts`, `ci.yml`) y documentada en `.env.example` y `docs/ENTORNO_DESARROLLO.md` |
| 2026-11-25 | Cova | #15: `fare-strategy` reutiliza `VesselKind` y `FareCategory` del dominio de tarifas, sin duplicar sus tipos |
| 2026-11-27 | Pamela | Fila y salidas (#43, PR #58): auditoría obligatoria en casos de uso, bloqueo de muelle FOR UPDATE en transacciones, verificación global de embarcacion activa con indice unico parcial, validación Zod y prueba E2E de flujo de fila/abordaje |
| 2026-11-27 | Omar (con Claude) | Escaneo del QR (#44): `/admin/taquilla` con cámara (html5-qrcode 2.3.8) o lector USB; `boardWithQr` en una transacción (bloqueo de la salida, cupo, tarifa con la Strategy de #15, cobro `FARE_CHARGE`, venta `QR_BALANCE`, abordaje con lugar, credencial y paso de tiempo, bitácora); al llenarse cierra y pasa la siguiente; vehículos en el transbordador; aviso al pasajero cada 5 s (`GET /api/pasajero/abordaje`); la tarifa usa una sola regla de descuento (`isDiscountActive`); pruebas de concurrencia (20 escaneos / 10 lugares) y de navegador |
| 2026-11-27 | Omar (con Claude) | Bitácora (#69): `/superadmin/bitacora` de solo lectura con filtros por usuario, acción y rango de fechas en hora de México (Zod; un filtro inválido se ignora y se avisa), 50 por página, detalle con contraseñas, tokens y secretos ocultos; prueba de integración de que la base no deja modificar ni borrar (RF-123) |
| 2026-11-27 | Cova | Taquilla (#45): venta agrupada de boletos en efectivo con tarifa vigente, caja abierta, lugares consecutivos y códigos únicos; cancelación transaccional con motivo, liberación del cupo, reembolso a saldo o registro de devolución contra el turno de caja y bitácora |
| 2026-11-27 | José | Notificaciones al pasajero (#74): bandeja con contador de no leídas y leídas en `/pasajero`, API `GET/PATCH /api/pasajero/notificaciones`, disparo automático al acreditar recargas en monedero (RF-106), difusión de avisos de servicio (RF-107), formato de reembolso por cancelación (RF-108) e interruptor de preferencias en `/pasajero/cuenta` con auditoría (RF-109) |
| 2026-11-27 | Omar (con Claude) | Mapa en vivo (#72): `/pasajero/mapa` y `/admin/mapa` con MapLibre 6.18.0 + OpenStreetMap, consulta cada 7 s (`GET /api/mapa`), llegada por distancia y velocidad o por duración del cruce, aviso de "última ubicación hace…", lista accesible si el equipo no soporta WebGL; repositorio con la última ubicación por salida (LATERAL); simulador `dev:simular-viaje` mientras llega el GPS (#49) |
| 2026-11-27 | Cova | Issue #38: Checkout Pro de prueba, pagos pendientes idempotentes, webhook con firma válida y consulta al proveedor, crédito `TOPUP_ONLINE` y bitácora en una transacción, estado de pago protegido por pasajero y pantalla de recarga; integración repetida en paralelo acredita una sola vez |
| 2026-11-28 | José | Issue #73: publicación y cierre de avisos del muelle o generales con `assertRole("ADMIN")`, Zod y bitácora (`/admin/avisos`), más avisos vigentes y suspensiones de servicio en `/pasajero` (RF-103 a RF-105) |
| 2026-11-28 | Diego (con Claude) | Viajes del chofer (#49): casos de uso `listMyVessels`, `startTrip`, `finishTrip` (delega en la función de regreso del #46, cableado pendiente) y `recordLocation`; `PrismaTripRepository.startTripInTx` (candado del muelle, `version`, bitácora en la misma transacción y `P2002` → `DRIVER_ALREADY_IN_TRANSIT`); `POST /api/chofer/ubicacion` (varios puntos, tope por minuto de viaje, 401/403/409/429); pantalla `/chofer` con mis embarcaciones, iniciar viaje, GPS cada 3–5 s, cola sin conexión y Wake Lock; respaldo del admin en `/admin/operacion` (`DockTrips`: iniciar viaje y aviso si supera `max_trip_minutes`) |
| 2026-11-29 | Cova | Revisión de PR #80: la lista de abordajes excluye salidas canceladas y limita a 100; motivo asociado a su etiqueta; tras cancelar se confirma la acción y el comprobante marca el boleto como cancelado |
| 2026-11-30 | Cova | Revisión final de PR #80: el callback de cancelación se ejecuta dentro de la acción de `useActionState` para que no se pierda al revalidar; prueba E2E confirma mensaje, comprobante cancelado y cupo actualizado |
| 2026-11-29 | Cova | Revisión PR #81: reintentos PENDING/REJECTED aceptan un nuevo `providerPaymentId`; una segunda aprobación con otro ID conserva el primer abono y registra `DOUBLE_PAYMENT_REFUND_NEEDED`; `package-lock.json` regenerado tras integrar `develop` |
| 2026-11-30 | Cova | Revisión PR #81: un webhook aprobado para una recarga `REFUNDED` se rechaza y registra `PAYMENT_ALREADY_REFUNDED`, sin acreditar el monedero; pruebas unitarias y de integración |
| 2026-12-02 | Omar (con Claude y Antigravity) | Rediseño del login (`9209ef7`): logo oficial, panel de marca responsivo, `PasswordInput` con mostrar/ocultar y estilos de formulario accesibles |
| 2026-12-02 | Omar (con Claude y Antigravity) | Rediseño de cuenta e inicio (`5934821`): `AuthShell` en pantallas de cuenta, inicio público con marquee del logo y `TypewriterText`, skeletons de carga en toda la app (`src/components/ui/skeleton.tsx`), textos sin flecha `⇄` y sistema de diseño en `design-system/paso-de-lanchas/MASTER.md` |
| 2026-12-02 | Omar (con Claude y Antigravity) | Rediseño del inicio del pasajero (`/pasajero`): encabezado con iniciales, tarjeta principal de QR, avisos y abordaje jerarquizados, mapa en vivo, tablero de muelles y notificaciones con `tabular-nums`, accesos rápidos con íconos sin códigos RF, avisos del servicio limitados a los 2 más recientes (el resto en "Ver N avisos más"; las suspensiones siempre visibles), entrada escalonada respetando `prefers-reduced-motion`, skeleton a medida y `BottomNav` con safe-area |
| 2026-12-02 | Omar (con Claude y Antigravity) | Ronda full-stack de rediseño: fondo parallax y hover escalado en `/`; nuevo orden de `/pasajero` (saldo + QR + avisos + mapa incrustado girado ≈ 37° con trazo real OSM y popup + Muelles ahora + 3 accesos rápidos); enum `announcement_icon` en Prisma + migración `20261202190000_icono_de_avisos`, selector con vista previa en `/admin/avisos`, ilustraciones SVG animadas y parpadeo cada 5 min; `/pasajero/notificaciones` dedicado + `GET /api/pasajero/notificaciones/no-leidas` + barra inferior de 6 ítems con insignia; capacidades confirmadas (lanchas 40, transbordador 12 autos y 10 motos), coordenadas reales en seed y script `npm run dev:demo` |
| 2026-12-03 | Omar (con Claude) | Barra inferior del pasajero: Notificaciones solo con la campana (a 375 px el texto se cortaba), nombre accesible "Notificaciones, N sin leer" (`iconOnly` en `BottomNav`) y etiquetas de 9.5 px a 11 px |
| 2026-12-03 | Omar (con Claude y Antigravity) | Rediseño de `/pasajero/qr` (`QR.dc.html` y `Abordado.dc.html`): selector Peatón/Con vehículo con caché offline en IndexedDB (`qr:*`), vehículo opcional dentro del QR (`PL1.<credencial>.<código6>.V<uuidSinGuiones>`) validado en servidor dentro de la transacción de `boardWithQr`, verificación visible en taquilla, confirmación en vivo `"¡Listo, abordaste!"` (polling cada 4 s) y enlace con scroll suave a `/pasajero#mapa-en-vivo`; `flujo-completo.spec.ts` verifica que el pasajero ve la confirmación sin recargar tras el escaneo |
| 2026-12-03 | Omar (con Claude y Antigravity) | Íconos de vehículos por tipo y color (`src/domain/vehicles/vehicle-appearance.ts` y `VehicleIcon`) integrados en `/pasajero/vehiculos` (rediseñado con selector visual, vista previa en vivo y eliminación con confirmación), `/pasajero/qr`, `"¡Listo, abordaste!"` y taquilla; rediseño de `/pasajero/saldo` (tarjeta `"Saldo actual"`, filtros en servidor por tipo con `aria-pressed`, movimientos agrupados por día en hora de México y filas expandibles con enlace al comprobante) y `/pasajero/saldo/recargar` (montos rápidos, cálculo de viajes con tarifa vigente, mensajes claros sin detalles técnicos, vistas de regreso aprobada/pendiente/rechazada y objetos planos `TopUpLimitsView`) |
| 2026-12-03 | Omar (con Claude) | Mi cuenta: botón rojo "Cerrar sesión" junto al nombre y correo (`LogoutButton variant="danger"`; en celular solo el ícono, con el texto para lectores de pantalla) |
| 2026-12-03 | Omar (con Claude y Antigravity) | Rediseño de administración parte 1 (operación diaria) y Reportes (#75): marco con barra superior azul marino y navegación agrupada, tablero `/admin`, taquilla (`/admin/taquilla` con contadores, cambio e impresión), operación y lista de pasajeros (`/admin/operacion/[id]` con filtros, teléfono enmascarado y CSV), recargas (`/admin/recargas` con QR, cambio y últimas recargas del turno), corte de caja (`/admin/caja` con conteo declarado, diferencia y migración `20261203120000_conteo_corte_de_caja`), y Reportes (`/admin/reportes` con agregaciones en hora de México, gráficas SVG accesibles y CSV protegido); inventario en `docs/rediseno/admin-inventario.md` |
| 2026-12-03 | Omar (con Claude y Antigravity) | Rediseño de administración parte 2 (gestión del muelle) y arqueo ciego: arqueo ciego en `/admin/caja` (`evaluateBlindCount` en `cash-desk.ts`, sin revelar esperado antes del conteo y nota obligatoria en diferencias), flota (`/admin/flota` con `VesselIcon`, KPIs, chofer/operación en vivo y bloqueo de cambio de estado en tránsito), choferes (`/admin/choferes` con viajes de hoy, en viaje ahora e historial de viajes), tarifas (`/admin/tarifas` con vigencia programable, confirmación Antes → Después y autor en historial), descuentos (`/admin/descuentos` con vista maestro-detalle, aprobados vigentes/por vencer y bitácora transaccional), horario semanal + suspensión + servicio extraordinario unificados con avisos en `/admin/avisos`, mapa en vivo del admin en 2 columnas con alertas de `max_trip_minutes`, `dev-demo.ts` enriquecido y nueva E2E `flota.spec.ts` |
| 2026-12-03 | Omar (con Claude y Antigravity) | Correo real con Brevo (SMTP con STARTTLS, timeouts de 10 s, validación diferida en producción, manejo de fallos sin 500 ni deshacer cambios de contraseña y `npm run correo:prueba`) y arranque seguro de producción (`npm run prod:arranque`, lógica pura en `src/lib/prod-setup.ts` y catálogos compartidos en `prisma/catalog-data.ts`) |
| 2026-12-04 | Omar (con Claude y Antigravity) | Rediseño del chofer (`/chofer`): «Mis embarcaciones» con `VesselIcon`, ocupación de pasajeros y vehículos, confirmación con lugares libres, consulta cada 10 s (`GET /api/chofer/embarcaciones`) e historial «Mis viajes de hoy» en hora de México (`listDriverTodayTrips`); «Viaje en tránsito» con cronómetro real `mm:ss`, `TripTracker` rediseñado (cola sin conexión, sin señal, permiso denegado, Wake Lock), mini mapa SVG ligero del trazo real (`crossing-progress.ts`), alerta de `max_trip_minutes` y advertencia de cruce corto (`crossing_minutes`); vista «Viaje terminado» con salida de regreso real; inventario en `docs/rediseno/chofer-inventario.md` |
| 2026-12-04 | Omar (con Claude y Antigravity) | Rediseño de superadministración (`/superadmin`): barra superior morada (`--super: #3B2A5C`), tablero accionable en `/superadmin`, cuentas del personal con invitación por enlace de un solo uso (48 h alta / 30 min restablecer, sin contraseñas por correo y respaldo con contraseña temporal si falla SMTP), búsqueda, último acceso y acciones contextuales con confirmación; computadoras autorizadas con solicitudes pendientes en ámbar, navegador/sistema resumido (`authorized_devices.client_info`, migración `20261204120000_info_navegador_computadora`), filtros por muelle/estado y revocación confirmada; bitácora con chips por categoría (`auditActionCategory`), resumen legible + JSON saneado expandible y `GET /api/superadmin/bitacora/export.csv`; inventario en `docs/rediseno/superadmin-inventario.md` |
| 2026-12-04 | Omar (con Claude y Antigravity) | Seguridad, reglas de negocio y archivos: validadores Zod de lista blanca (`src/domain/shared/validators.ts`, `docs/rediseno/validaciones.md`); regla de un solo descuento por viaje en curso dentro de `boardWithQr` con bloqueo del pasajero y aviso en taquilla y `"¡Listo, abordaste!"`; almacenamiento privado real con `@vercel/blob` 2.9.0 (`FileStorage`, `VercelBlobStorage`, `LocalFileStorage` solo en local, magic bytes JPEG/PNG/WebP ≤ 5 MB) para credenciales, vehículos (sin campo de URL) y foto de perfil; Mercado Pago con `MP_MODE` (`sandbox`/`production`); verificación de correo directa a `/login` sin token en la URL; `ConfirmDialog` accesible en cerrar sesión y cambios/restablecimientos de contraseña; cookie de sesión del navegador para personal (`ADMIN`/`SUPERADMIN`/`DRIVER`) |
| 2026-12-04 | Omar (con Claude y Antigravity) | Ronda B de rediseño del pasajero: barra del QR con ola de agua animada (`.qr-wave`, ámbar en ≤ 5 s, quieta en reduced-motion); `BoatButton`/`BoatLink` con silueta de casco de lancha en `SubmitButton` y `"Mostrar mi QR"`; `useFormValidity` con botón gris deshabilitado y texto de ayuda hasta completar campos obligatorios en login, registro, recuperar, restablecer, cambiar contraseña, vehículos y Mi cuenta; enlace único `"Ir a Mi cuenta"` en `/pasajero`, retiro del pie y sección `"Seguridad"` en `/pasajero/cuenta`; campana `NotificationBell` arriba a la derecha en encabezados del pasajero y barra inferior de 5 ítems con QR destacado al centro (`featured` en `BottomNav`); botón `"Ampliar mapa"` con `<dialog>` modal nativo y `map.resize()`; catálogo puro de marcas/modelos en México (`vehicle-catalog.ts`), 10 carrocerías SVG en `VehicleIcon`, `CatalogCombobox` accesible con opción libre y pruebas Vitest/Playwright actualizadas |
| 2026-12-05 | Omar (con Claude y Antigravity) | Superadministración con gestión y análisis (bloque 1): alcance `.theme-super` en `globals.css` y migración de colores fijos en gráficas SVG de reportes a variables CSS; extracción de `SideNav` (`src/components/navigation/side-nav.tsx`) compartido entre `AdminNav` y `SuperadminNav`; marco de `/superadmin` con barra superior delgada morada y barra lateral agrupada (`Inicio · Gestión · Análisis · Sistema`); traslado de Flota, Choferes y Reportes (`/superadmin/{flota,choferes,reportes}` y `/api/superadmin/reportes/export.csv`) a rol exclusivo `SUPERADMIN` con `redirects()` permanentes en `next.config.ts`; vista compartida `StaffLiveMapView` para `/admin/mapa` (`ADMIN`) y `/superadmin/mapa` (`SUPERADMIN`); pruebas E2E (`flota.spec.ts`, `reportes.spec.ts`) e inventarios actualizados |
| 2026-12-05 | Omar (con Claude y Antigravity) | Superadministración con gestión y análisis (bloque 2): `actorRole: "ADMIN" | "SUPERADMIN"` y validación de muelle existente en avisos y horarios (`publishAnnouncement`, `closeAnnouncement`, `updateServiceHours`, `setServiceSuspension`, `setExtraService`); traslado de Tarifas (`/superadmin/tarifas`) y Avisos y horario (`/superadmin/avisos` con selector de muelle `?muelle=` y destino «General» o cualquier muelle) con `redirects()` permanentes en `next.config.ts`; Descuentos compartido (`src/components/discounts/`) en `/admin/descuentos` y `/superadmin/descuentos` con búsqueda en servidor por nombre/correo (`?q=`, 2–80 caracteres); actualización de `AdminNav`, `SuperadminNav`, tablero `/superadmin`, pruebas Vitest y E2E (`avisos.spec.ts`, `notificaciones.spec.ts`, `descuentos.spec.ts`) |
| 2026-11-29 | Diego (con Claude) | Terminar viaje (#49): composeFinishTrip arma `finishTrip` con `createReturnDeparture` (#46); acciones del chofer y del admin; botón con confirmación (`TripActionButton`); prueba de integración de punta a punta |
| 2026-12-03 | Diego (con Claude) | PWA (#76): manifiesto e íconos (RF-125); Serwist con `@serwist/turbopack` (versiones exactas) que solo guarda archivos estáticos (`src/lib/pwa/cache-rules.ts`, con pruebas); la última información sin conexión vive en IndexedDB por usuario (`src/lib/offline-storage.ts`: saldo, movimientos y viajes de la primera página) y se borra al cerrar sesión; página `/sin-conexion` con saldo, movimientos, viajes y QR, y aviso "Sin conexión" en el layout del pasajero (RF-126); recarga sola al volver la conexión (RF-127); el service worker solo se registra en producción |
| 2026-12-06 | Omar (con Claude) | Integración de la PWA de Diego (#97) con `develop`: conflictos resueltos conservando `qr-storage.ts` (credencial, preferencias y vehículos) y `offline-storage.ts` para los datos nuevos; `/~offline` arma el QR rediseñado con `qr:meta:<usuario>` y lo muestra primero; regla `NetworkOnly` para navegaciones del pasajero (sin ella el respaldo nunca se mostraba); `start_url` `/pasajero`; versión de la precarga con `VERCEL_GIT_COMMIT_SHA` o `git rev-parse` sin salto de línea; se quitan `esbuild-wasm` y `navigationPreload`; íconos del logo oficial; borrado de datos sin conexión al llegar a `/login`; `connection-banner.tsx`; instantánea de movimientos solo en la página 1 sin filtro |
| 2026-12-06 | Omar (con Claude) | Alerta Dependabot #4 (GHSA-mrhx-c7xc-m3w5, Zod < 4.6.6 agota memoria con arreglos grandes): la versión vulnerable 4.1.11 llegaba por `@vercel/blob` → `@vercel/oidc` → `@vercel/cli-config`; `overrides` en `package.json` (`"@vercel/cli-config": { "zod": "$zod" }`) la sustituye por el Zod del proyecto (4.6.7). `npm audit` aún reporta `effect` (ReDoS) dentro de `@prisma/config`: solo lee la configuración local de Prisma y su "arreglo" bajaría Prisma a 6.12, así que se deja con Prisma 7.10.1 fijado |
| 2026-12-06 | Omar (con Claude) | Mercado Pago en modo prueba con credenciales nuevas: `MP_MODE="sandbox"` acepta `APP_USR-` (prefijo actual de las credenciales de prueba) además de `TEST-`; con `APP_USR-` redirige al `init_point`, con `TEST-` al `sandbox_init_point`; en prueba no se prellena el correo del pasajero; guía en `docs/ENTORNO_DESARROLLO.md` (4.5 bis) |
| 2026-12-06 | Omar (con Claude) | Vercel Blob con OIDC: `resolveFileStorage` usa `VercelBlobStorage` sin token cuando solo existe `BLOB_STORE_ID` (`@vercel/blob` se autentica con `VERCEL_OIDC_TOKEN`); `BLOB_READ_WRITE_TOKEN` sigue funcionando; `env.ts`, `.env.example` y guía actualizados |
| 2026-12-06 | Omar (con Claude y Antigravity) | Validaciones, fotos y pasajero — ronda 1: `input-limits.ts` + `PhoneInput` en todos los formularios (placas 3–10, celulares 10 dígitos, capacidades máx. 500/200 y validación de servidor); subida de fotos por archivo privado con magic bytes y bitácora en flota (`/api/superadmin/flota/[id]/foto`) y choferes (`/api/superadmin/choferes/[id]/foto`); cambiar foto y retirar solicitud `PENDING` en `/pasajero/descuento` con `ConfirmDialog` y control de concurrencia; corrección del reinicio del mapa ampliado cada 7 s (`initialDocksRef` + datos compartidos sin polling duplicado); capacidades predeterminadas de transbordador (`default-capacities.ts` y `seed.ts`); y pantalla `"¡Llegaste a {destino}!"` + estado `"En camino"` en `/pasajero` y `/pasajero/qr` |
| 2026-12-06 | Omar (con Claude y Antigravity) | Filas por tipo y confirmaciones del chofer — ronda 2: migración `20261206120000_filas_por_tipo_y_confirmaciones` (`vessel_kind`, `arrival_confirmed_at/by`, `start_requested_at/by`, índice `departures_one_boarding_per_dock_kind` y check `departures_confirmed_before_boarding`); filas y abordaje independientes para Lancha y Transbordador; nuevos casos de uso `declareDriverDock`, `confirmArrival`, `rejectArrival`, `requestTripStart`, `cancelTripStartRequest`, `rejectTripStart` y `startTrip` exclusivo de confirmación del admin con validación de horario (`SERVICE_CLOSED`); selector `Lancha | Transbordador` en `/admin/taquilla` y rechazo `VEHICLE_NOT_ALLOWED_ON_BOAT` sin cobro; paneles separados + sección «Por confirmar» con auto-refresco en `/admin/operacion` y alerta en `/admin`; flujo completo del chofer en `/chofer` con estados sin muelle / por confirmar llegada / en fila / vuelta vacía / solicitar salida / rechazos; pruebas Vitest, integración y Playwright (`chofer-confirmaciones.spec.ts`) y ADR 0003 |
| 2026-12-07 | Omar (con Claude y Antigravity) | Área del administrador (ADR 0004): `vessel_scope` en `users` y `authorized_devices` (migración `20261207120000_area_del_administrador`), reglas `staff-area.ts`, rechazo `WRONG_AREA` al iniciar sesión, área efectiva en `getCurrentStaffPost`, taquilla/operación/tablero filtrados y verificados en servidor (`OUT_OF_AREA`), selector de área en cuentas del personal y computadoras con bitácora (`STAFF_AREA_CHANGED`, `DEVICE_AREA_CHANGED`), cuentas `admin.coa.lanchas`/`admin.coa.transbordador` en el seed y E2E `area-admin.spec.ts` |
| 2026-12-07 | Omar (con Claude y Antigravity) | Flota, choferes, recargas y navegación (ADR 0005): espacios compartidos de vehículos en el transbordador (`vehicle_space`, migración `20261207130000_espacios_vehiculos_y_embarcacion_en_uso`), códigos de flota `L-NN`/`T-NN` con lista de libres, embarcación en uso del chofer (`active_since`, `takeVessel`/`releaseVessel`, `VESSEL_IN_USE`, `VESSEL_NOT_IN_USE`, `CURRENT_VESSEL_BUSY`), visor ampliado de credenciales de descuento, recarga mínima de $1 y `HomeBackGuard` con login reemplazando el historial; E2E `flota-codigos.spec.ts` |
| 2026-12-08 | Omar (con Claude) | Formularios, fotos y mapa: reducción de fotos en el navegador (`prepare-image.ts`, `ImageFileInput`) y `bodySizeLimit` de 4 MB; colores por lista (`COLOR_OPTIONS`, `ColorSelect`) validados en servidor; `useFormValidation` sin la letra perdida en placas y motivos del botón deshabilitado (`form-issues.ts`); `productNameSchema` para marca/modelo; «Ampliar mapa» para admin y superadmin; E2E `vehiculos-formulario.spec.ts` |
| 2026-12-08 | Omar (con Claude y Antigravity) | Parte 2 de la ronda de ajustes (ADR 0006): solicitudes de suspensión/reanudación y servicio extraordinario entre muelles (`dock_service_requests`, `requestServiceChange`, `cancelServiceChangeRequest`, `respondServiceChangeRequest`, bitácora `SERVICE_CHANGE_*`), cambios generales del superadmin (`applyGlobalServiceChange`), salida cancelada sin otra salida activa de la embarcación y aviso al chofer, fila con salida estimada en «Muelles ahora» (`estimateQueueDepartures`), validación de formularios con `setTimeout(0)`; pruebas `service-requests.test.ts` (unitaria e integración) y E2E `solicitudes-servicio.spec.ts` |
| 2026-12-08 | Omar (con Claude y Antigravity) | Parte 3 de la ronda de ajustes (ADR 0007): QR con 1 a 5 boletos; vista previa sin cobro en taquilla (`previewQrBoarding`, `confirmQrBoardingAction`), cobro único al titular con acompañantes sin cuenta y `ticket_code`, descuento solo al titular y por credencial física («Mostró credencial en taquilla»), reembolso al titular al cancelar un acompañante, «Acompañante de …» en la lista y CSV, lugares de la venta en «¡Listo, abordaste!»; pruebas de dominio y caso de uso, E2E `qr-varios-boletos.spec.ts` y E2E de taquilla con el paso «Cobrar 1 boleto» |
| 2026-12-08 | Omar (con Claude y Antigravity) | Parte 4 de la ronda de ajustes (ADR 0008): Web Push con `web-push` 4.0.0 (VAPID, `PushToggle`, `POST/DELETE /api/pasajero/push`, manejadores `push`/`notificationclick` en `sw.ts`) y bandeja para avisos, suspensión, reanudación, servicio extraordinario, tarifas y horario; notificaciones de operación del admin (insignia en «Operación», campana y cuadro en taquilla, `GET /api/admin/notificaciones`); `VAPID_SUBJECT` mal escrito ya no impide arrancar la app; E2E `notificaciones-admin.spec.ts` y tarifa en `notificaciones.spec.ts` |
| 2026-12-08 | Omar (con Claude y Antigravity) | Push también al terminar el servicio extraordinario (antes solo bandeja) y para notificaciones personales creadas en transacciones: recarga en línea (webhook sin exponer datos), reembolsos por salida cancelada, incidentes y boleto cancelado en taquilla con reembolso a saldo (nueva notificación `BOARDING_CANCELLED_REFUND`); los casos de uso devuelven las notificaciones creadas y `createPushPersonalNotifications` las envía con `after()` |
| 2026-12-09 | Omar (con Claude y Antigravity) | Ronda de abordaje, parte 1: QR «Lancha \| Transbordador» con «Voy a pie» en transbordador, confirmación de abordaje que no aparecía tras un viaje terminado, bicicletas sin placas (`requires_plate`, migración `20261209120000_bicicleta_sin_placas`) y `ScrollTable` en tablas del superadmin; E2E «la bicicleta se registra sin placas» |
| 2026-12-09 | Omar (con Claude y Antigravity) | Ronda de abordaje, parte 2 (ADR 0009): reabrir abordaje (`BOARDING_CLOSED → BOARDING`) con degradación a la fila de la salida que abordaba sin pasajeros, botones «Reabrir abordaje» y «Cancelar» en «Viajes del muelle», `?cancelar=1` en el detalle; pruebas de dominio, caso de uso, integración (`reabrir-abordaje.test.ts`) y E2E (`reabrir-abordaje.spec.ts`, embarcación `E2E-02` en Villa Allende) |
| 2026-12-09 | Omar (con Claude y Antigravity) | Ronda de abordaje, parte 3 (ADR 0010): cancelación de boletos desde la app del pasajero (reembolso mientras aborda, sin reembolso con abordaje cerrado, más baratos primero), «Avisar asiento libre» del chofer confirmado por el admin (migración `20261209130000_asiento_libre_del_chofer`), «Tus viajes en curso» y «Mostrar mi QR otra vez»; pruebas de dominio, casos de uso, integración (`cancelar-boletos-pasajero.test.ts`) y E2E (`cancelar-boletos-pasajero.spec.ts`) |
| 2026-12-09 | Omar (con Claude y Antigravity) | Ronda de abordaje, parte 4 (ADR 0011): boletos que no caben se cobran y se apartan en la siguiente lancha en fila con llegada confirmada (aviso ámbar y desglose en taquilla, «Apartado · código · lugar» al imprimir), reembolso al cancelar esa salida, chofer sin poder soltar una lancha con apartados y apartado cancelable con reembolso desde la app; pruebas de dominio, caso de uso, integración y E2E (`qr-varios-boletos.spec.ts` con `E2E-L2`) |
| 2026-12-09 | Omar (con Claude) | Logo nuevo (lancha con sol, olas y faro): `public/brand/logo-paso-de-lanchas*.png` recortados; versión clara `logo-paso-de-lanchas-claro-640.png` (barco en blanco) para el fondo azul marino, elegida con `tone="onDark"` (predeterminado) en `BrandLogo`; íconos de la PWA, `apple-icon`, `icon.png` y `favicon.ico` sobre fondo blanco; logo del panel de `AuthShell` más pequeño por la nueva proporción (~1.56:1) |
| 2026-12-09 | Omar (con Claude y Antigravity) | QR completo (#39), sin quitar nada de lo existente: motivos de rechazo en taquilla (vencido, alterado, no es de Paso de Lanchas, sesión cerrada, ya usado) y en recargas, `ALREADY_USED` antes de cobrar y por `P2002`; «Cerrar sesión en todos mis dispositivos» (sesiones, QR y push) con bitácora `SIGNED_OUT_EVERYWHERE`; pruebas unitarias, de integración (`sign-out-everywhere.test.ts`) y E2E (`cerrar-sesion-todos.spec.ts`) |
| 2026-12-10 | Omar (con Claude y Antigravity) | Salir de la fila con permiso del admin (ADR 0012): bloqueo `QUEUE_EXIT_REQUIRED` en servidor al soltar/usar embarcación o cambiar de muelle con llegada confirmada, solicitud del chofer, confirmación del admin con reembolso de apartados y renumeración, rechazo con motivo, bitácora `QUEUE_EXIT_*`, migración `20261210120000_solicitud_salir_de_fila`; `QrCameraScanner` compartido y «Escanear QR» en Recargas; pruebas unitarias, integración (`salir-de-fila.test.ts`) y E2E (`salir-de-fila.spec.ts`) |
| 2026-12-10 | Omar (con Claude y Antigravity) | Lugares libres más bajos y QR otra vez en la misma salida (ADR 0013): `lowestFreeSeats` en QR, apartados y efectivo con índice único parcial (migración `20261210130000_lugares_libres_reutilizables`); en Lancha, varias compras del mismo pasajero en una salida hasta 5 boletos activos (`remainingQrTickets`, `TICKET_LIMIT_REACHED`), tarjeta única y cancelación sobre todas sus ventas de esa salida; pruebas de dominio, caso de uso, integración y E2E |
| 2026-12-10 | Omar (con Claude y Antigravity) | Venta en efectivo con paso de confirmación: vista previa de solo lectura con desglose del servidor, «Corregir» / «Confirmar compra» (Enter/Esc) y `TICKET_SALE_TOTAL_CHANGED` si la tarifa cambió; pruebas de dominio, caso de uso y E2E (`taquilla.spec.ts`, `lista-pasajeros.spec.ts`) |
| 2026-12-10 | Omar (con Claude y Antigravity) | Registro de devoluciones (ADR 0014): campos de devolución en `boardings` con `CHECK` y relleno del historial, `recordBoardingCancellation` en todos los caminos de cancelación, efectivo devuelto desde el turno de quien cancela, corte de caja y reportes (bruto, devoluciones por fecha de devolución, neto, CSV) y cancelación en taquilla con las reglas de la app (sin devolución con abordaje cerrado); pruebas de dominio, caso de uso, integración (`refunds-ledger.test.ts`) y E2E (`taquilla.spec.ts`) |
| 2026-12-10 | Omar (con Claude y Antigravity) | Ingreso por día con detalle de cada compra y recarga (superadmin todos los muelles; admin solo su muelle y área en `/admin/ingresos`), CSV por día y «lo más nuevo arriba» en las listas con fecha; pruebas de dominio, caso de uso, integración (`day-detail.test.ts`) y E2E (`ingresos-por-dia.spec.ts`) |
| 2026-12-10 | Omar (con Claude y Antigravity) | Cancelar en transbordador (ADR 0015): solo abordando y sin reembolso en la app y en taquilla, liberando lugar y espacio de vehículo; avisos «Cancelar sin reembolso» y «Sin devolución»; pruebas de dominio, caso de uso, integración (`cancelar-transbordador.test.ts`) y E2E (`cancelar-boletos-pasajero.spec.ts`) |
| 2026-12-10 | Omar (con Claude y Antigravity) | Transbordador con otro vehículo (ADR 0016): volver a pasar el QR en la misma salida hasta 5 boletos, vehículo extra con lugar del conductor, espacio y su tarifa, cada vehículo una vez por salida (`boardings_one_active_per_vehicle`), «Vehículo extra» en taquilla; pruebas de caso de uso, integración (`transbordador-otro-vehiculo.test.ts`, incluye abordar otro transbordador con el primero en camino) y E2E (`qr-varios-boletos.spec.ts`) |

## Registro de errores y soluciones

| Fecha | Error / problema | Causa | Solución |
|---|---|---|---|
| 2026-11-17 | `P1000: Authentication failed` al migrar | Un PostgreSQL instalado en Windows ocupaba el puerto 5432 y respondía en lugar del de Docker | El proyecto usa los puertos 5434 (desarrollo) y 5435 (pruebas) |
| 2026-11-17 | `npm i prisma` instaló la 8.0 RC | npm tiene la etiqueta "latest" en una versión candidata | Prisma y @prisma/client fijados en 7.10.1 |
| 2026-11-22 | Playwright: `Executable doesn't exist ... chrome-headless-shell` | Faltaba descargar el navegador de pruebas en esa computadora | `npx playwright install chromium` (una vez por computadora) |
| 2026-11-23 | Playwright: `getByLabel` encuentra dos campos iguales después de navegar | Next.js 16 deja oculta la pantalla anterior al navegar con un enlace | Usar `getByRole("textbox", { name })`, que solo encuentra lo visible |
| 2026-11-23 | Playwright: `Cannot use 'import.meta' outside a module` al importar Prisma en una prueba | Playwright carga las pruebas como CommonJS y el cliente de Prisma es un módulo ES | Preparar datos con un script `tsx` (`scripts/dev-prepare-e2e-accounts.ts`) desde `globalSetup` |
| 2026-11-18 | `npm run check` falla en `database-rules.test.ts` | Docker Desktop estaba cerrado (la prueba de integración necesita la base de pruebas) | Abrir Docker Desktop, `docker compose up -d` y `npm run db:test:prepare` (la base de pruebas se vacía al reiniciar Docker) |
| 2026-11-23 | Un integrante no podía hacer `git push` de su rama ni abrir su PR | Tenía solo permiso de lectura en el repo de la organización (los que sí pudieron trabajaban desde un *fork*) | Equipo `desarrollo` con permiso de escritura (D26) |
| 2026-11-24 | `Route "/pasajero/qr": Next.js encountered uncached data during prerendering` | Con `cacheComponents`, `requireRole` (cookie + base) se llamaba fuera de `<Suspense>` | Mover `requireRole` a un componente interno y envolverlo en `<Suspense>` en `page.tsx` |
| 2026-11-24 | Página recargándose sin parar y `Cannot find module @tailwindcss/turbopack` | Un `npm run dev` seguía corriendo mientras `npm ci` reinstalaba `node_modules` | Detener todos los servidores, `rm -rf node_modules .next`, `npm ci` y levantar un solo `npm run dev` |
| 2026-11-24 | `env.QR_SIGNING_SECRET` es `string \| undefined` | La variable es opcional en `src/lib/env.ts` | Función `getQrSigningSecret()` en `src/infrastructure/qr/qr-key.ts`, que falla con mensaje claro si falta |
| 2026-11-25 | Un QR queda inservible tras iniciar sesión en otro celular | El `POST /api/qr/credential` revoca la credencial anterior y el primer celular conservaba la suya en IndexedDB sin volver a preguntar | `GET /api/qr/credential?id=…`: con internet se consulta y, solo si responde `active: false`, se borra `qr:<userId>` y se pide una nueva |
| 2026-11-25 | `/pasajero/qr` muestra "No pudimos activar tu QR" (500 en el servidor) | `QR_SIGNING_SECRET` vacía en `.env.local`: `.env.example` la trae en blanco | Generarla con el comando de `.env.example` y reiniciar `npm run dev` (Next solo lee las variables al arrancar) |
| 2026-11-25 | `npm run check` falla con `The table public.users does not exist` en las pruebas de integración | La base de pruebas estaba vacía o sin las migraciones nuevas que entraron al fusionar `develop` | `docker compose up -d`, `npm run db:test:prepare` y volver a correr `npm run check` |
| 2026-11-27 | Prueba de 20 escaneos concurrentes falla con Prisma `P2028: Unable to start a transaction in the given time` | El `maxWait` predeterminado de 2 s no alcanzaba mientras las transacciones esperaban el bloqueo del muelle | Configurar `maxWait: 10_000` en `PrismaBoardingStore.run` |
| 2026-11-25 | `zsh: no matches found: --include=*.ts` al usar `grep` | zsh expande `*.ts` antes de pasarlo a `grep` | Poner el patrón entre comillas: `--include="*.ts"` |
| 2026-11-27 | El inicio del pasajero mostraba dos veces el tablero de muelles | Al resolver un conflicto quedó repetido `<DocksLiveBoard>` en `src/app/pasajero/page.tsx` | Se quitó el repetido (PR del #44); al resolver conflictos, revisar la pantalla y no solo que compile |
| 2026-11-27 | Playwright: `getByRole("alert")` encuentra dos elementos | Next.js agrega su propio aviso de navegación con `role="alert"` | Darle nombre a la región (`aria-label`) y buscarla con `getByRole("alert", { name })` |
| 2026-11-27 | La prueba de 20 escaneos QR simultáneos agotaba la espera de transacción al correr toda la suite | Prisma agotaba el `maxWait` predeterminado mientras las pruebas de integración competían por conexiones | Aumentar `maxWait` de la transacción a 10 s y el límite de esa prueba a 15 s |
| 2026-11-27 | MapLibre 6: `Worker failed to load` y el mapa no se dibuja | Con el empaquetado de Next.js, MapLibre no encuentra su worker por la ruta relativa | `scripts/copy-maplibre-worker.mjs` lo copia a `public/vendor/` (predev/prebuild) y `setWorkerUrl` apunta ahí |
| 2026-11-28 | `Calling setState synchronously within an effect` en `trip-tracker.tsx` (regla `set-state-in-effect`) | Un `setGps("error")` directo en el cuerpo del efecto, cuando el navegador no tiene geolocalización | Moverlo a `queueMicrotask(() => { if (!stopped) setGps("error"); })`. Los `setState` dentro de callbacks (`watchPosition`, listeners, `flush`) sí están permitidos |
| 2026-11-28 | `npx tsc --noEmit` falla en `.next/types/validator.ts` (`LayoutProps`, `Cannot find module ...layout.js`) | Tipos de rutas viejos de otra rama que sí tenía layouts | `rm -rf .next && npx next typegen`; repetirlo al cambiar entre ramas con y sin layouts |
| 2026-11-28 | Pruebas de integración fallan con `departures_one_active_per_vessel` | La base permite una sola salida activa por embarcación y los tests reutilizaban la misma lancha | Crear una embarcación nueva por salida (`createVessel()` en los tests) |
| 2026-11-28 | Borrar un usuario falla si la bitácora lo referencia | `audit_logs` es de solo inserción y guarda `user_id` | En pruebas, bitácora con `userId: null`; no borrar filas de `audit_logs` |
| 2026-11-28 | E2E: falla el login "otra computadora" y `dev-e2e-boarding.ts` (`departures_one_active_per_vessel`) | Las pruebas manuales dejaron salidas activas y cambiaron el `dock_id` de los administradores del seed en la base de desarrollo | `npx prisma migrate reset` y `npm run db:seed`; al terminar pruebas manuales, no restaurar a mano |
| 2026-11-28 | El conteo de `trip_locations` sube muy poco en una computadora | `watchPosition` solo emite cuando la posición cambia; una Mac fija casi no cambia | Probar con Chrome → DevTools → Sensors o con un celular en movimiento (HTTPS) |
| 2026-12-02 | Playwright: `getByLabel("Contraseña")` encuentra dos elementos | El botón del ojo de `PasswordInput` tiene `aria-label` `"Mostrar contraseña"` | Buscar la etiqueta exacta: `getByLabel("Contraseña", { exact: true })`. |
| 2026-12-02 | La suite completa de Playwright falla por tiempo de espera en pruebas distintas cada vez (p. ej. `page.goto("/admin")` > 30 s) aunque cada archivo pasa solo | `next dev` compila cada página bajo demanda y 4 workers lo saturan en Windows | Con `--workers=2` bajan las fallas (de 6 a 3) pero no desaparecen; probar contra build de producción. Pendiente de resolver. |
| 2026-12-03 | `departures-queue.spec.ts` falla ("Cerrar abordaje" sigue visible) y `flujo-completo` no corre | `npm run dev:demo` y Playwright comparten la base de desarrollo: la prueba cierra el abordaje de la lancha de la demo y la suya sube a abordando | Detener `dev:demo` y borrar las salidas activas antes de correr Playwright; al terminar, volver a lanzar `npm run dev:demo` (limpia al iniciar) |
| 2026-12-03 | "Only plain objects… can be passed to Client Components" al abrir /pasajero/saldo/recargar | la página pasaba los límites como instancias de `Money` a `TopUpForm` (cliente) desde el PR #81 | convertirlos en el servidor a texto (`TopUpLimitsView`); nunca pasar clases a componentes de cliente |
| 2026-12-03 | Las recargas en línea no arrancan | `.env.local` usaba `MERCADOPAGO_ACCESS_TOKEN`/`MERCADOPAGO_WEBHOOK_SECRET` y el código lee `MP_ACCESS_TOKEN`/`MP_WEBHOOK_SECRET` (como `.env.example`) | usar los nombres de `.env.example` |
| 2026-12-03 | `/admin/flota` (y choferes, tarifas, descuentos) truena con "uncached data during prerendering" | Leen la sesión arriba de la página sin `<Suspense>` propio; el layout viejo envolvía todo y lo ocultaba | `loading.tsx` en cada segmento (o componente interno + `<Suspense>` en `page.tsx`); el `<Suspense>` del layout no cuenta para la navegación instantánea |
| 2026-12-03 | "Cerrar sesión" del admin no hace nada si se presiona apenas carga la página | El esqueleto (fallback) de la barra superior también tenía un botón real que se reemplazaba al llegar los datos | Los esqueletos no llevan botones ni enlaces reales (`aria-hidden`) |
| 2026-12-03 | El mensaje "Turno cerrado. Efectivo a entregar…" desaparece al cerrar la caja | `CloseShiftButton` tenía `key={activeShift?.id}`: al cerrarse el turno cambiaba la `key` y React lo volvía a montar, perdiendo el estado | Sin `key` que cambie con los datos en componentes que muestran el resultado de su propia acción |
| 2026-12-03 | "Hydration failed" en `/admin/reportes` | Los `<title>` de las gráficas SVG mezclaban texto y variables (`{day.label}: Saldo {…}`); React 19 necesita una sola cadena dentro de `<title>` | Usar una plantilla: `<title>{`${a}: ${b}`}</title>` |
| 2026-12-03 | Vercel no aplicaba las migraciones (Neon sin `announcements.icon` ni `cash_shifts.counted_cash`) | El *Build Command* era el predeterminado (`npm run build` → `next build`); `docs/ENTORNO_DESARROLLO.md` decía que migraba | Aplicadas a mano con la cadena directa de Neon y *Build Command* nuevo que migra solo en `VERCEL_ENV=production` (ver la guía) |
| 2026-12-03 | En producción no se podía iniciar sesión ni registrarse | sin SMTP real (`SMTP_HOST=localhost` por defecto) y sin forma de aprobar la primera computadora del superadmin | Brevo por SMTP y `npm run prod:arranque` |
| 2026-12-04 | La bitácora y el inicio del superadmin mostraban acciones en crudo (p. ej. `TRIP_FINISHED_RETURN_QUEUED`) | `AUDIT_ACTION_LABELS` usaba nombres que el código no escribe (`DRIVER_ASSIGNED`, `DISCOUNT_REQUEST_APPROVED`) y le faltaban 10 acciones reales | Se agregaron con su categoría y una prueba que revisa cada una; al crear una acción de bitácora nueva, agrégala al mapa en `src/domain/audit/audit-log.ts` |
| 2026-12-04 | Con el botón deshabilitado hasta que el formulario sea válido, el login quedaba gris tras el autocompletado del navegador | Chrome/Safari rellenan sin disparar `input` | `input:-webkit-autofill` lanza una animación `autofill-detect` (en `globals.css`) y `useFormValidity` escucha `animationstart` y `focusin` |
| 2026-12-04 | Tras reiniciar la computadora, Playwright falla en pruebas distintas (`toHaveURL` sin navegar) | `next dev` compila cada página la primera vez y tarda más que la espera de la prueba | Arrancar `npm run dev` antes y abrir las páginas principales una vez; luego correr la suite (Playwright reutiliza el servidor) |
| 2026-12-06 | Sin conexión, la página del pasajero mostraba el error del navegador en vez de `/~offline` | Serwist solo aplica `fallbacks` a peticiones que atiende alguna regla de `runtimeCaching`, y no había regla para navegaciones | Regla `NetworkOnly` (no guarda nada) para las navegaciones de `/pasajero` en `src/app/sw.ts` |
| 2026-12-06 | El service worker no se registra en el navegador integrado de la app de Claude ("unknown error when fetching the script") | Ese navegador no admite service workers | Probar la PWA en Chrome o con un Chromium de Playwright (`launchPersistentContext`), con `npm run build && npm run start` |
| 2026-12-06 | Las credenciales de prueba de Mercado Pago empiezan con `APP_USR-` y la app las rechazaba en `MP_MODE=sandbox` | Mercado Pago cambió el prefijo: ya no entrega `TEST-`; las de prueba son de la cuenta vendedora de prueba y comparten prefijo con producción | `sandbox` acepta `APP_USR-` y `TEST-`; la diferencia la da de dónde se copia el token («Credenciales de prueba») |
| 2026-12-06 | En producción, subir una foto decía "No se configuró el almacenamiento privado de archivos (BLOB_READ_WRITE_TOKEN)" aunque el Blob Store estaba conectado | Vercel ahora conecta los Blob Stores con `BLOB_STORE_ID` + OIDC y ya no crea `BLOB_READ_WRITE_TOKEN`; el código exigía el token | Aceptar `BLOB_STORE_ID` y dejar que `@vercel/blob` use OIDC |
| 2026-12-03 | `Property 'url' does not exist on type 'HandlerDidErrorCallbackParam'` en `sw.ts` | El `matcher` de `fallbacks` recibe `{ request, error, event, state }`; solo el de `runtimeCaching` trae `url` | En `fallbacks`, usar `new URL(request.url).pathname` |
| 2026-12-03 | Los cambios no se reflejan en `npm run dev` después de probar la PWA | El service worker registrado con `npm run start` en el mismo origen (`localhost:3000`) sigue sirviendo archivos de su caché | DevTools → Application → Service Workers → Unregister y Clear site data |
| 2026-12-03 | `zsh: no matches found` con `src/app/serwist/[path]` | zsh interpreta `[...]` como patrón de archivos | Poner la ruta entre comillas |
| 2026-12-06 | El mapa ampliado volvía al encuadre inicial cada 7 s | El modal montaba `<LiveMap initial={data}>` y el efecto que crea MapLibre dependía de `initial.docks`: cada consulta lo destruía y lo volvía a crear | Muelles iniciales en una `ref`, efecto solo con `[embedded, inModal]` y el modal recibe los datos del mapa de fondo (`externalData`) sin otro `setInterval` |
| 2026-12-06 | Tras aplicar una migración y `prisma generate` con `npm run dev` encendido, `/login` se recargaba sola sin fin (Playwright: "element was detached from the DOM") | Caché de Turbopack en `.next` desactualizada: cada carga disparaba Fast Refresh y una recarga completa | Detener el servidor, `rm -rf .next` y volver a levantar `npm run dev` después de regenerar Prisma |
| 2026-12-06 | El botón de registro/alta seguía gris con el celular "921 123 4567" (autocompletado o tecleado con espacios) | `maxLength={10}` nativo contaba los espacios antes de limpiarlos y cortaba dígitos; además el formulario revisaba la validez antes de que `PhoneInput` limpiara el valor | `PhoneInput` sin `maxLength` nativo (recorta `sanitizeMexicanPhoneInput`; `pattern` y Zod exigen 10) y vuelve a emitir `input` tras limpiar |
| 2026-12-06 | E2E del chofer y recorrido completo fallaban a veces en la suite completa | `chofer-confirmaciones.spec.ts` usaba el abordaje de Coatzacoalcos y el mismo chofer de prueba que `flujo-completo` en paralelo con taquilla y fila | Proyectos de Playwright encadenados: `celular` → `flujo` → `flujo-chofer` (corren solos al final) |
| 2026-12-06 | `computadoras.spec.ts` fallaba 1 de cada 3 veces en "Confirmar revocación" | El clic en "Revocar" llegaba antes de hidratar la página y se perdía | Reintentar el clic hasta ver la confirmación (`expect(...).toPass()`) |
| 2026-12-07 | Antigravity se detenía sin cambiar nada ("a tool required the command permission") | Sus reglas solo permiten comandos exactos (`npx tsc`, no `npx tsc --noEmit`) y sin pantalla rechaza cualquier otro | En la especificación: no ejecutar ningún comando; Claude hace migraciones, `prisma generate`, formato y pruebas, y le pasa la lista de errores de tipos |
| 2026-12-07 | `flujo-completo` y `taquilla.spec.ts` fallan a veces con "Escanea el QR del pasajero" | Con la suite completa en `next dev`, el QR se envía antes de hidratar la página y llega vacío | Pasan al repetirlas solas; pendiente esperar la hidratación antes de escanear |
| 2026-12-08 | En producción, subir una foto tomada con la cámara mostraba "This page couldn't load"; capturas y fotos de WhatsApp sí subían | Las Server Actions aceptan 1 MB por defecto (y Vercel corta en 4.5 MB); una foto de cámara pesa 3–12 MB | Reducir la foto en el navegador antes de enviarla (`prepare-image.ts`) y `bodySizeLimit: "4mb"` |
| 2026-12-08 | Al teclear la placa se perdía la tercera letra (justo cuando el formulario pasaba a ser válido) | `useFormValidity` hacía `setState` dentro del mismo evento `input`, antes del `onChange` de React: el re-render devolvía el campo controlado a su valor anterior | Calcular la validez después del evento (hoy con `setTimeout(0)`); nunca actualizar estado de forma síncrona desde un listener nativo del formulario |
| 2026-12-08 | En el navegador integrado, Enter en el login no enviaba aunque los campos estaban llenos | `requestAnimationFrame` se pausa en pestañas o paneles ocultos: la validez no se recalculaba y el botón seguía deshabilitado | `useFormValidation` usa `setTimeout(0)` en lugar de `requestAnimationFrame` |
| 2026-12-08 | `service-requests.test.ts` (integración) fallaba a veces en la suite completa | Al aceptar, el cambio se aplicaba a **todos** los muelles de la base, que otras pruebas crean y borran en paralelo; y la segunda prueba dependía del servicio extraordinario de la primera | Aceptar una solicitud aplica solo a los dos muelles de la solicitud; la prueba concurrente suspende o reanuda según el estado actual |
| 2026-12-08 | E2E de notificación de tarifa: el pasajero seguía en `/login` al abrir su bandeja | La prueba navegaba antes de que terminara el inicio de sesión | Esperar `toHaveURL(/\/pasajero/)` después de `login()` antes de `page.goto` |
| 2026-12-08 | Una salida en fila no aparecía en «Muelles ahora» | La embarcación de la prueba estaba `SEIZED` y la fila solo muestra embarcaciones `ACTIVE` (comportamiento correcto) | Al probar a mano, usar una embarcación activa |
| 2026-12-09 | El pasajero no veía «¡Listo, abordaste!» al abordar el transbordador después de un viaje en lancha | `shouldPollPassengerBoarding` dejaba de consultar si el último viaje estaba terminado o cancelado (sigue visible 30 min), así que nunca detectaba el abordaje nuevo | `passengerBoardingPollMs`: siempre se consulta mientras la pantalla está visible (4 s en el QR, 10 s en el inicio tras un viaje terminado) |
| 2026-12-09 | E2E: `Unknown field requiresPlate` en `/pasajero/vehiculos` | El `next dev` seguía con el cliente de Prisma anterior a la migración | Detener el servidor, borrar `.next` y volver a levantarlo tras `prisma generate` |
| 2026-12-09 | Prueba de integración nueva fallaba con `fares_no_overlap` | Creaba una tarifa `GENERAL` de lancha encima de la vigente (la base no permite vigencias traslapadas) | Reutilizar la tarifa vigente y crear una solo si no hay (como `board-with-qr.test.ts`) |
| 2026-12-09 | E2E de reabrir: cerraba el abordaje equivocado | La base de desarrollo tenía otra lancha abordando en Villa Allende y la prueba hacía clic mientras la vista se refrescaba | Esperar el mensaje de cada acción y recargar antes de decidir; cerrar las sobrantes hasta que aborde `E2E-02` |
| 2026-12-09 | Prueba de integración nueva fallaba al limpiar con `audit_logs es de solo inserción` | Borrar un usuario hace `SET NULL` en `audit_logs`, que la base no permite modificar | No borrar usuarios de prueba que tengan bitácora (correos únicos por prueba) |
| 2026-12-09 | `prisma migrate status` decía que faltaba una migración tras renombrar su carpeta | Se renombró la carpeta después de aplicarla en local y `_prisma_migrations` guardaba el nombre viejo | `UPDATE _prisma_migrations SET migration_name = '<nuevo>'` con `npx prisma db execute --stdin` (solo en la base local) |
| 2026-12-09 | E2E: `getByRole("button", { name: "Cerrar sesión" })` encontraba dos botones | El botón nuevo «Cerrar sesión en todos mis dispositivos» también contiene «Cerrar sesión» | Buscar con una expresión exacta (`/^(Salir \()?Cerrar sesión\)?$/`) o `exact: true` |
| 2026-12-10 | Playwright: con 4 trabajadores fallaban pruebas distintas de taquilla, QR, caja y cancelación | Comparten el pasajero de abordaje, la caja y la salida abordando de Villa Allende (una por muelle y tipo): la preparación de una borraba los datos de otra | Proyecto `abordaje-va` con `workers: 1` en `playwright.config.ts` (corren una tras otra en paralelo con el resto); la preparación de cuentas borra los boletos que otra prueba dejó en `E2E-02` |
| 2026-12-10 | CI: la prueba de integración de cancelar en transbordador fallaba al limpiar | Borraba el muelle (referenciado por la computadora autorizada, que no se borra por la bitácora) y la tarifa que creó, que otras pruebas en paralelo usaban | En la limpieza no borrar usuarios, computadoras, muelles ni tarifas compartidas |
| 2026-12-10 | En `/admin/operacion`, la tarjeta de «asiento libre» salía dos veces (y React avisaba «Each child in a list should have a unique key») | Al integrar la parte 3, el bloque quedó copiado también dentro de la sección «Solicitudes recibidas» | Se quitó la copia; al resolver conflictos, buscar bloques repetidos (`grep -c "<lista>.map"`) |
| 2026-12-10 | E2E: el clic en el enlace del día en Reportes nunca terminaba («waiting for element to be visible, enabled and stable») | Las tablas `sr-only` de las gráficas estiraban la página en celular (una `<table>` no respeta el ancho de 1 px de `sr-only`) y la página se desplazaba de lado a lado | Envolver la tabla en `<div className="sr-only">`; nunca poner `sr-only` directo en una `<table>` |
| 2026-12-06 | El mapa ampliado (`<dialog>`) se reiniciaba cada 7 s perdiendo zoom y selección | El modal montaba `<LiveMap initial={data} inModal />` con `data` cambiante y el `useEffect` que creaba MapLibre dependía de `initial.docks`, además de duplicar el `setInterval` | Leer `initial.docks` desde una `ref` (dependencias solo `[embedded, inModal]`) y compartir `externalData`/`externalOffline` desde el mapa padre para no duplicar polling ni recrear el mapa |

## Datos pendientes de confirmar en campo

- **Coordenadas de los muelles (CONFIRMADO, OpenStreetMap 2026-12-02):** Terminal Coatzacoalcos `18.145843, -94.410690`
  y Terminal Villa Allende `18.149288, -94.406965` (actualizadas en `prisma/seed.ts` y `src/domain/map/crossing-route.ts`).
- **Capacidad de lanchas (CONFIRMADO por PO, 2026-12-02):** todas las lanchas = **40 pasajeros** (hoy operan 2; el resto
  está embargado por el SAT).
- **Capacidad del transbordador (CONFIRMADO por PO, 2026-12-06):** **40 pasajeros; 15 automóviles, 15 camionetas, 10 motocicletas y 10 bicicletas** (valores predeterminados en `src/domain/fleet/default-capacities.ts` y `prisma/seed.ts`).
- **Operación simultánea y control de salidas (RESUELTO por PO, 2026-12-06):** Lancha y Transbordador tienen filas y abordajes separados por muelle; el chofer declara muelle y solicita salida, y el administrador del muelle de origen confirma tanto la llegada como la salida respetando el horario de servicio (ADR 0003).
- **PENDIENTE:** si una lancha no se llena, ¿sale tras un tiempo máximo o espera siempre? (mientras, el admin puede cerrar el abordaje).
- **PENDIENTE:** ¿el transbordador sale al llenarse o tiene horario fijo?
- Horario de servicio por muelle, duración del cruce, ritmo de llegada de pasajeros.
- Tarifa vigente del transbordador por tipo de vehículo (prensa: $15 auto, $5 moto, $1 peatón; hay nota de alza a $30).
- Validación actual de descuentos estudiante/INAPAM; conectividad en muelles; si los choferes tienen celular con GPS y datos.
- `max_trip_minutes` (hoy 60): duración máxima de un cruce antes de avisar al admin; confirmar con la visita de campo
  (el cruce típico es `crossing_minutes`, 10).

| 2026-11-24 | Pamela | Fila y salidas (#43, PR #58): auditoria obligatoria en casos de uso, bloqueo de muelle FOR UPDATE en transacciones, verificacion global de embarcacion activa con indice unico parcial, validacion Zod y prueba E2E de flujo de fila/abordaje |

| 2026-11-24 | Pamela | Cancelar salida y regreso (#46, PR #59): merge con #58, promocion automatica a BOARDING al cancelar salida BOARDING, reembolsos en efectivo persistidos en bitacora (CASH_REFUND_READY), unitOfWork obligatorio y funcion compartida de reembolsos |
