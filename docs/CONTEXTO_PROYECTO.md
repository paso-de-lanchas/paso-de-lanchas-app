# Contexto del proyecto — léelo primero

> Documento para cualquier persona o IA que vea este proyecto por primera vez. Cuenta **qué construimos, por qué,
> qué se ha decidido y en qué punto estamos**, desde el inicio hasta hoy. Se actualiza en orden cronológico
> (agrega entradas al final de la sección «Línea de tiempo»; no borres historia).

## 1. Qué es

Proyecto de **ingeniería de software** de un equipo de 5 estudiantes (Omar, Pamela, Diego, José y Cova):
una plataforma **totalmente funcional** para digitalizar el **paso de lanchas y el transbordador** que cruzan el río
Coatzacoalcos entre **Coatzacoalcos y Villa Allende, Veracruz, México**.

Es **una sola aplicación web progresiva (PWA)**: el pasajero la usa en su celular (instalable en la pantalla de inicio)
y el personal la usa en las computadoras del muelle. Funciona como un **metro donde el celular es la tarjeta**:
el pasajero muestra un QR dinámico, el administrador lo escanea, se cobra del saldo y se asigna un **número de lugar en
la embarcación que está cargando en ese muelle**. Hay dos muelles (Coatzacoalcos y Villa Allende); las embarcaciones
cargan en ambos, salen al llenarse y alternan de muelle. Nunca se permite abordar a más personas (o vehículos) que la capacidad de la salida.

### Roles (todos en la misma web app)
- **Pasajero:** registro/inicio de sesión, saldo, recargas (taquilla o en línea con tarjeta), historial de viajes,
  **galería de vehículos** (elige con cuál cruza en el transbordador), unidades activas, tiempo a la próxima salida,
  datos de la embarcación (nombre, color, capacidad, chofer), **mapa en vivo** y su **QR para abordar**.
- **Chofer:** solo «Mis embarcaciones», **Iniciar viaje** (comparte su GPS en vivo a todos) y **Terminar viaje**.
- **Administrador:** es también el taquillero. Escanea QR, recarga en efectivo, registra abordajes de taquilla
  (personas sin celular), cierra abordaje, puede iniciar/terminar viajes como respaldo, administra flota, choferes,
  horarios, tarifas y avisos, ve ocupación en vivo y listas de pasajeros, y **genera los reportes**.
- **Superadministrador:** crea cuentas de administrador y chofer, aprueba las computadoras del muelle y consulta la auditoría.

No hay vista para autoridades: el administrador genera y entrega los reportes.

## 2. Contexto real (investigación + información del equipo, nov-2026)

- Lanchas operadas por la **Sociedad Cooperativa de Transporte Fluvial (Transfluvial)**. Lanchas de ~40 pasajeros.
  **Hoy solo operan 2 lanchas**; las demás están embargadas por el SAT. 2 muelles del lado de Coatzacoalcos.
- Tarifa lancha desde 15-dic-2025: **$7 general, $5 estudiante/INAPAM**.
- Transbordador municipal (Grijalva: autos, motos y personas; Laguna de Coapa: motos y personas).
  **Hoy solo funciona 1 transbordador**; el otro está descompuesto. Tarifas reportadas: ~$15 auto, $5 moto, $1 peatón (por verificar).
- Por eso la flota es **ilimitada y con estados** (Activa, En mantenimiento, Embargada, Fuera de servicio);
  al pasajero solo se le muestran las activas.
- Demanda reportada: cayó de ~11,000 a ~5,000 usuarios diarios (efecto del Túnel Sumergido, 2017, peaje ~$49–51).
- Problemas: boleto de papel en efectivo, sin control digital de aforo ni información al usuario; cierres por clima.
- Detalle completo y fuentes: documento 01 de planeación (Word, en la carpeta compartida del equipo; no se sube al repositorio).

## 3. Decisiones tomadas

| # | Decisión | Motivo |
|---|---|---|
| D1 | Metodología **Scrum** guiada por **prototipo gráfico** (Figma), sprints de 2 semanas | Validar con usuarios antes de codificar |
| D2 | **Una sola web app PWA** con roles (no app nativa + panel aparte) | Equipo de 5 que se inicia en un entorno real; 1 proyecto, sin tiendas de apps; la nativa costaría +40–60 % sin aportar nada indispensable |
| D3 | Roles: Pasajero, Chofer (mínimo), Administrador (= taquillero, genera reportes), Superadministrador | Simplificar; sin vista de autoridad ni de operador aparte |
| D4 | **Next.js + TypeScript** (frontend + API juntos), arquitectura limpia por carpetas (domain/application/infrastructure/app) | Un solo proyecto y lenguaje sin perder SOLID |
| D5 | **PostgreSQL + Prisma**; tiempo real por consultas periódicas (5–10 s), sin Redis ni WebSockets | Simplicidad; transacciones seguras para saldo y aforo |
| D6 | **El celular es la tarjeta:** QR dinámico TOTP generado en la PWA, **funciona sin internet**; el admin lo escanea (cámara o lector USB). Sin tarjetas NFC | Seguro contra capturas; no requiere hardware especial |
| D7 | Escaneo = **una transacción** (bloquear viaje → cupo → cobro → abordaje); QR de un solo uso | Cero sobreventa y cero cobro doble |
| D8 | Recarga **en taquilla** (efectivo, con el admin) **y en línea** con tarjeta vía **Mercado Pago o Stripe** (modo prueba en desarrollo) | Nunca tocamos datos de tarjeta; webhook firmado acredita el saldo |
| D9 | **Mapa en vivo con el GPS del celular del chofer** mientras el viaje está «En tránsito»; pantalla encendida con Wake Lock; MapLibre + OpenStreetMap | Rastreo real sin comprar hardware; limitación aceptada: requiere la página abierta |
| D10 | Seguridad admin: sin registro público, **computadoras autorizadas** por el superadmin, Argon2, bloqueo por intentos, sesiones que expiran, bitácora. **Sin restricción por IP** | Decisión del equipo: la IP era excesiva |
| D11 | Hosting **Vercel + Neon/Supabase**; GitHub + Actions; Vitest + Playwright | Gratuito y sencillo |
| D12 | Equipo de 5: Omar (PO + arquitectura), Pamela (Scrum Master + requisitos), Diego (frontend), José (UX/UI), Cova (BD). **Todos participan en todo** | Aprendizaje completo y sin dependencias de una persona |
| D13 | **Dos muelles con taquilla** (Coatzacoalcos y Villa Allende). Cada salida tiene origen y destino; cada admin y computadora autorizada pertenece a un muelle; el pasajero no elige dirección (la determina el muelle donde lo escanean) | Las embarcaciones cargan en ambos lados |
| D14 | Las embarcaciones **salen al llenarse** (sin horario fijo). Fila de embarcaciones por muelle; al llenarse pasa a Abordando la siguiente o se crea lista de espera para la próxima que llegue; al **Terminar viaje** se abre automáticamente la salida de regreso. Estados de la salida: En fila → Abordando → Abordaje cerrado → En tránsito → Finalizado | Así opera el cruce real |
| D15 | Al pasajero se le muestra, por muelle: embarcación cargando y ocupación, embarcación en camino con tiempo estimado de llegada y estimado de salida por ritmo de abordaje. «Horarios» = **horario de servicio** | No hay hora fija de salida |
| D16 | Misma tarifa en ambos sentidos | Confirmado por el equipo |
| D17 | **Venta**: un solo cobro puede incluir varios boletos (Venta 1:N Abordaje). La venta lleva canal (QR con saldo o taquilla), forma de pago y total; cada Abordaje es un boleto con su lugar y su tarifa. El máximo de boletos por venta es una regla de configuración | Observación del equipo («¿cómo compro más de un boleto?») |
| D18 | No hay compra de boletos en línea: en línea solo se recarga saldo. El boleto se genera al abordar (QR) o en la taquilla | La salida es «al llenarse» y el lugar se asigna en el muelle |
| D19 | **Incidente**: si una embarcación sufre un incidente, la salida afectada se reasigna (pasajeros a la lista de espera con prioridad, sin volver a cobrar) o se reembolsa. La fila de embarcaciones sigue siendo la Salida en estado «En fila» | Observación del equipo («reasignar por cualquier accidente») |
| D20 | Versiones: **Node 24 LTS**, **Next.js 16.4**, **React 19**, **Tailwind 4**, **Prisma 7.10.1 fijado** (la 8.0 aún es RC), **PostgreSQL 17** (misma versión en local, CI y Neon) | Estables y con soporte durante todo el proyecto |
| D21 | Entorno local: **Docker solo para los servicios** (PostgreSQL de desarrollo en el puerto **5434**, de pruebas en **5435**, Mailpit, Adminer) y Node instalado en cada computadora; la app en Docker queda como opción | En Windows, Next.js dentro de Docker es lento; el 5432 lo ocupa un PostgreSQL instalado en Windows |
| D22 | *(Reemplazada por D26 el 2026-11-23.)* Mientras el equipo se integra, `develop` **no exige aprobación** en GitHub (sigue exigiendo pull request y sin force push); cada PR debe llevar al menos un comentario de revisión. `main` sigue con 2 aprobaciones | El equipo aún no participa en las revisiones y bloqueaba todo el avance |
| D23 | **Reparto por módulos** (19 módulos de los RF): Omar — acceso, superadministración, auditoría; Pamela — operación de muelles, flota, choferes, reportes; Diego — QR, viajes del chofer, mapa, PWA; José — cuenta, vehículos, información al pasajero, horario y avisos, notificaciones; Cova — saldo, abordaje y taquilla, tarifas. Detalle en `docs/MODULOS_Y_RESPONSABLES.md` | Cada quien es dueño de punta a punta de sus módulos |
| D24 | **Login propio, sin librería** (ADR 0002 aceptada el 2026-11-22): Argon2id + sesiones en la tabla `sessions` (solo el hash del token) con cookie `HttpOnly`, `requireRole` en servidor y `proxy.ts` solo como filtro rápido. Se descartó Auth.js (en mantenimiento) y Better Auth (exige sus tablas `account`/`verification` y cambiar `users`/`sessions`; las reglas del personal se programan igual) | Usar nuestras tablas tal cual y entender/controlar cada parte |
| D25 | **Seguridad del personal** (issue #9): bloqueo de 15 min (`lockout_minutes`) tras `max_failed_logins` intentos para chofer, admin y superadmin, no para el pasajero; computadora autorizada solo para admin (de su muelle) y superadmin (cualquiera aprobada); inactividad de `session_timeout_minutes_staff` para admin y superadmin. `authorized_devices.dock_id` pasa a ser opcional: sin muelle = computadora de oficina del superadmin | Al pasajero no se le puede dejar sin abordar con intentos maliciosos; el chofer usa su propio celular; el superadmin no tiene muelle |
| D26 | **Permisos en GitHub** (reemplaza a D22): equipo `desarrollo` con permiso de **escritura** en `paso-de-lanchas-app` para los 5. En `develop`: todo entra por PR (sin push directo, sin force push ni borrado), la CI («Lint, tipos, pruebas y build») debe estar en verde y se exige la **aprobación del responsable del código** (`.github/CODEOWNERS` = Omar); un cambio subido después de aprobar pide aprobar de nuevo. Solo Omar fusiona; como administrador puede fusionar sus propios PRs sin aprobación (GitHub no deja aprobarse a uno mismo), pero también con la CI en verde. Los compañeros siguen revisando con comentarios según la tabla de `docs/MODULOS_Y_RESPONSABLES.md`. `main` sigue con 2 aprobaciones | Con solo lectura nadie más podía subir ramas al repo (quien no usaba *fork* no podía hacer push) ni aprobar el PR de `develop` → `main`; al dar escritura, sin estas reglas cualquiera podría fusionar su propio PR o subir directo a `develop` (la regla anterior no exigía PR, aunque D22 lo decía) |

## 4. Reglas que SIEMPRE se deben seguir

Este proyecto es **ingeniería de software**: todo código debe:
- Seguir **SOLID, DRY, KISS, YAGNI** y Clean Code.
- Respetar los **patrones de diseño** definidos (Repository, Strategy para tarifas, State para el ciclo del viaje y de
  la embarcación, Adapter para la pasarela de pagos, Factory, Unit of Work, inyección de dependencias).
- Cumplir los **atributos de calidad** (ISO/IEC 25010): rendimiento (escaneo < 2 s p95), disponibilidad ≥ 99.5 %,
  seguridad, integridad (0 sobreventas), usabilidad (abordar en ≤ 2 toques), mantenibilidad (≥ 80 % cobertura en dominio),
  escalabilidad, portabilidad (Chrome/Edge y Safari iOS 16.4+).
- Aplicar **principios de seguridad del software** (OWASP Top 10, mínimo privilegio, defensa en profundidad,
  validación de entradas, secretos fuera del repositorio, auditoría, LFPDPPP para datos personales y ubicación).
- Mantener actualizados `CLAUDE.md` (cómo trabajamos, estado, cambios, errores) y este archivo, y **subir los cambios
  constantemente** al repositorio mediante pull requests.

## 5. Línea de tiempo

### 2026-11-08 — Sprint 0: arranque
- Se definió la idea general del producto.
- Investigación en internet de historia, operadores, tarifas y problemática del cruce.
- Documento Word de planeación v1.0 (6 integrantes; app nativa + panel web + backend NestJS separado).
- Se crearon `CLAUDE.md` y este archivo.

### 2026-11-08 — Sprint 0: acuerdos del equipo (planeación v1.1)
- Felipe sale del equipo; quedan 5 integrantes con roles redefinidos y participación de todos en todo.
- El equipo aporta datos actuales: 2 lanchas operando (resto embargadas), 1 transbordador operando (otro descompuesto).
- Se simplifica la solución a **una sola web app PWA** y a los roles Pasajero, Chofer, Administrador y Superadministrador
  (decisiones D2–D12).
- Se descarta la restricción por IP para administradores.
- Se actualizan el Word (v1.1), `CLAUDE.md` y este archivo.

### 2026-11-08 — Sprint 0: operación en dos muelles y plan detallado (planeación v1.2)
- El equipo aclara que las embarcaciones cargan en Coatzacoalcos **y** en Villa Allende, salen al llenarse,
  puede haber fila de embarcaciones por muelle, ambos muelles tienen taquilla con internet y la tarifa es igual
  en ambos sentidos (decisiones D13–D16).
- **Pendientes de campo:** regla de salida si la lancha no se llena; si el transbordador sale al llenarse o por horario.
- En el Word, la organización del equipo pasa a la **sección 5** (después de la arquitectura) con responsabilidades por
  integrante y un **plan paso a paso por sprint** (0 a 7) que indica actividad, tecnología, responsable, participantes y resultado.
- El repositorio Git se creará más adelante, por decisión del equipo.
- **Siguiente:** visita de campo y Sprint 1 (requisitos funcionales y no funcionales + prototipo Figma).

### 2026-11-09 — Flujo de GitHub (borrador) y requisitos funcionales
- Existe la organización de GitHub **paso-de-lanchas** (sin repositorios todavía).
- `docs/02_Flujo_de_Trabajo_GitHub.docx` v1.0: **propuesta en borrador**, aún no aprobada; el equipo puede cambiarla.
  Propone 3 repos (**app** con todo el código, **documentacion**, **.github**), sin separar frontend y backend porque
  Next.js los une; ramas `main` (producción) y `develop` (integración/pruebas), ramas de trabajo
  `feature|fix|docs|chore|test/<issue>-descripcion` y `hotfix/`; PR con 1 aprobación de otra área y CI en verde;
  squash hacia develop; release por sprint con versión v0.N.0. Pendiente decidir si `app` es público o privado.
- `docs/03_Requisitos_Funcionales.docx` v1.0: **127 requisitos funcionales** (RF-001 a RF-127) en 19 módulos,
  redactados como «El sistema debe…» y clasificados como de **Usuario** (61) o de **Sistema** (66).
  RF-068 (regla de salida si la lancha no se llena) queda PENDIENTE de campo. Incluye propuestas a validar por el equipo:
  lista de espera (RF-062), corte de caja (RF-113), eliminación de cuenta (RF-016) y validación de descuentos (RF-017 a RF-020).
- **Siguiente:** revisión de los RF por el equipo, requisitos no funcionales y prototipo Figma.

### 2026-11-10 — Prototipo y modelo de datos
- Prototipo navegable en Claude Design: iteración 1 (inicio del pasajero, QR, confirmación de abordaje, taquilla con
  escaneo y sus resultados) e iteración 2 (mapa en vivo, pantallas del chofer, operación del muelle con fila de
  embarcaciones, lista de espera y cancelación de salida).
- Libro de diagramas en draw.io: modelo relacional (30 tablas, PostgreSQL/Prisma, con reglas de integridad) y
  entidad-relación en notación Chen (26 entidades, especialización de Usuario en 4 roles). El equipo lo está revisando.

### 2026-11-12 — Repositorios en GitHub
- Organización `paso-de-lanchas` con los repos **paso-de-lanchas-app** (público: todo el código, sin separar frontend y
  backend) y **.github** (perfil de la organización, plantillas de issues y pull requests, guía de contribución).
- Los documentos Word y diagramas **no** se suben: viven en la carpeta compartida en línea del equipo.
- Ramas `main` (producción) y `develop` (integración, rama por defecto), ambas protegidas: todo entra por pull request
  (1 aprobación hacia `develop`, 2 hacia `main`), sin force push ni borrado. Squash hacia `develop`; merge commit hacia `main`.
- **Siguiente:** que el equipo active 2FA y acepte la invitación, crear el team `desarrollo`, correcciones del diagrama ER.

### 2026-11-13 — Prototipo completo y modelo de datos final
- Prototipo en Claude Design terminado: **6 iteraciones, 31 pantallas**, que cubren los 127 RF (3: saldo, recargas y
  corte de caja; 4: cuenta, vehículos y descuentos; 5: flota, choferes, tarifas, horario, avisos y reportes;
  6: superadministrador, acceso del personal, venta en taquilla, lista de pasajeros, notificaciones y sin conexión).
- El equipo revisó el entidad-relación Chen y dejó observaciones (carrito, máximo de boletos, ticket en línea,
  reasignación por accidente) y una copia con una propuesta de carrito.
- Nueva hoja **Diagrama_ER-Final** (28 entidades) con esas observaciones resueltas: **Venta** en lugar de carrito,
  **Incidente** y reasignación a la lista de espera con prioridad (decisiones D17–D19).
- El relacional pasa a **v2.1** (32 tablas): nuevas `sales` e `incidents`; `boardings` apunta a `sales` y el pago, el
  administrador, la computadora y el turno de caja pasan a la venta; `waitlist_entries` gana `priority` y `origin_boarding_id`.
- **Pendiente:** definir el máximo de boletos por venta; revisión del ER final por el equipo.

### 2026-11-17 — Entorno de desarrollo y base del proyecto
- PRs #1 (documentación) y #2 (entorno Docker + guía `docs/ENTORNO_DESARROLLO.md`) fusionados a `develop`.
- `develop` deja de exigir aprobación (D22) porque el equipo aún no revisa.
- **Base del proyecto** (PR #3): Next.js 16 + TypeScript + Tailwind; `prisma/schema.prisma` con las **32 tablas**,
  19 enums y 68 llaves foráneas del relacional v2.1; migración inicial con los CHECK (saldo ≥ 0, cupo ≤ capacidad…),
  índices únicos parciales (un abordaje activo por pasajero y salida, una salida abordando por muelle, un viaje por
  chofer, una caja abierta por admin), exclusión de tarifas traslapadas y bitácora inmutable. Copia de consulta del
  script en `docs/base-de-datos/paso_lanchas_v2.1.sql`.
- Datos de ejemplo (`prisma/seed.ts`): 2 muelles, 5 embarcaciones, tarifas aproximadas, cuentas de prueba por rol.
- Vitest (13 pruebas: dinero, asignación de lugares y reglas de la BD), Playwright, ESLint, Prettier y CI en GitHub Actions.
- Pantallas temporales por rol y `GET /api/health`. Reparto de módulos (D23) y ADR 0002 (propuesta, D24).
- **Siguiente:** decidir ADR 0002, crear los issues del sprint 2 en GitHub, que el equipo prepare su computadora,
  visita de campo.

### 2026-11-18 — Arranca el sprint 2
- PR #3 fusionado a `develop` (CI en verde). Guía de contribución del repo `.github` actualizada (PR #1 de ese repo):
  enlaza la guía del entorno, pide `npm run check` antes de subir y aclara que nadie fusiona sin un comentario de revisión.
- Los 5 integrantes ya son miembros de la organización (Diego se unió el 18).
- Sprint 2 · Cimientos planeado en GitHub: milestone que vence el **sábado 21 de noviembre, 9:00 p. m.** (sprint corto
  para arrancar) y **17 issues (#4–#20)** asignados, cada uno con historia, criterios de aceptación, RF y pasos de
  programación (rama, archivos, casos de uso, pruebas y pantalla). Los módulos que no son login empiezan sin esperar a
  #7 usando los datos del seed.
- **Siguiente:** #4 (todos preparan su computadora), #5 (Omar decide la librería de login), visita de campo.

### 2026-11-22 — Decisión del login
- ADR 0002 **aceptada**: login propio sobre nuestras tablas (D24). No se instala librería de autenticación.
- Omar empieza a programar sus issues: #7 (iniciar y cerrar sesión, `requireRole`) primero, porque los demás módulos
  lo necesitan para quitar los usuarios de ejemplo; luego #6, #8 y #9.
- PRs #28 (índices únicos, #27), #29 (ADR) y #30 (login por rol, #7) fusionados a `develop`.
- Seguridad del personal (#9, D25): bloqueo por intentos, computadoras autorizadas con cookie de dispositivo (solo su
  hash en la base), cierre por inactividad, sesiones cortadas si se retira la computadora y bitácora de cada rechazo.
  Script de desarrollo `npm run dev:aprobar-computadoras` mientras llega la pantalla del superadmin (sprint 3).
- Registro de pasajero (#6): nombre, correo, celular a 10 dígitos y contraseña (8+ con letra y número); aviso de
  privacidad obligatorio (`privacy_accepted_at`). La cuenta nace `PENDING_VERIFICATION` con monedero en $0 y se activa
  con un enlace de 24 h que se confirma con un botón (no al abrirlo, para que los antivirus de correo no lo gasten).
  Si el correo ya existe, la pantalla responde igual y al dueño le llega un aviso. Correo por SMTP con nodemailer.
- Recuperar y cambiar contraseña (#8, 2026-11-23): "¿Olvidaste tu contraseña?" manda un enlace de 30 minutos y un
  solo uso (solo a cuentas activas, máximo 3 cada 30 minutos, misma respuesta exista o no el correo). Al usarlo se
  invalidan los demás enlaces, se quita el bloqueo por intentos y se cierran **todas** las sesiones. Cambiar la
  contraseña desde la cuenta pide la actual y cierra las demás sesiones. Con contraseña temporal
  (`must_change_password`, la que asigna el superadmin) el login lleva a `/cuenta/cambiar-contrasena` y `requireRole` /
  `assertRole` no dejan hacer nada más hasta cambiarla. Cada cambio avisa por correo al dueño.
- Calcular tarifa vigente al abordar (#15): Factory elige la estrategia de lancha o transbordador; ambas seleccionan
  la tarifa válida en el instante del abordaje. La estrategia de lancha aplica descuentos aprobados hasta el último día
  de vigencia en la fecha local de Coatzacoalcos; si no hay una tarifa aplicable, devuelve `FARE_NOT_CONFIGURED`.

### 2026-11-23 — Permisos del equipo en GitHub
- Un integrante no podía hacer push de su rama: todos tenían solo **lectura** en el repo de la organización. Pamela y
  José trabajaban desde un *fork*, por eso sí podían abrir PRs. La guía de contribución pedía clonar el repo de la
  organización, que sin escritura no deja hacer push.
- Se revisaron las reglas: `develop` solo impedía borrar y hacer force push; **no exigía PR** (lo contrario a D22).
- D26: equipo `desarrollo` con escritura; `develop` exige PR, CI en verde y la aprobación de Omar (`.github/CODEOWNERS`).
  Ahora también se puede completar el PR de `develop` → `main` (2 aprobaciones de personas con escritura).
- Pendiente: actualizar el documento Word 02 «Flujo de trabajo en GitHub» (v1.2).

### 2026-11-23 — Saldo, historial y recarga en efectivo (#37)
- En la rama `feature/37-saldo-y-recargas`: dominio de saldo en centavos, validación de límites configurables
  (`topup_min`/`topup_max`, con valores predeterminados de $10 y $2,000), historial paginado y aviso si el saldo es
  menor que la tarifa general vigente de lancha.
- Taquilla protegida para ADMIN: búsqueda por correo/celular, recarga en efectivo con caja abierta en la primera
  operación desde computadora autorizada, reembolsos y ajustes con motivo obligatorio; movimiento, saldo posterior,
  responsable y caja quedan registrados, con auditoría en la misma transacción.
- Las actualizaciones del saldo usan `version` para control optimista y reintentan conflictos. Las pruebas locales
  cubren dominio, casos de uso y dos recargas concurrentes; los reintentos concurrentes comparten un helper.

### 2026-11-24 — Cuentas del personal (#41)
- El superadministrador crea en `/superadmin/personal/nuevo` cuentas de **administrador** (con muelle obligatorio) y
  **chofer** (sin muelle). Nacen `ACTIVE`, con el correo ya confirmado y `must_change_password`. La contraseña temporal
  (12 caracteres sin 0/O/1/l/I, con `crypto.randomInt`) se muestra **una sola vez** y se manda por correo; si el correo
  falla, la cuenta queda creada y la pantalla lo avisa.
- En el detalle de cada cuenta: desactivar (borra sus sesiones en la misma transacción), reactivar, desbloquear
  (intentos en 0 y sin `locked_until`) y restablecer la contraseña (temporal nueva, cierra sesiones e invalida enlaces de
  recuperación pendientes). Los cambios de estado son condicionales para que dos superadmins no se pisen.
- Nunca se listan ni modifican superadministradores (incluido uno mismo) ni pasajeros: se tratan como si no existieran.
  Todo queda en la bitácora con quién lo hizo; la contraseña nunca se registra.

### 2026-11-24 — Computadoras del muelle (#42)
- `/superadmin/computadoras` con pestañas Pendientes / Aprobadas / Revocadas: quién la pidió, cuándo (nueva columna
  `authorized_devices.requested_at`), muelle, quién la aprobó y último uso (`last_seen_at`).
- Aprobar solo desde `PENDING`, con nombre y muelle (por defecto el del administrador que la pidió). La computadora de
  un administrador no puede quedar «de oficina» (sin muelle), porque el login la rechazaría; la del superadministrador sí.
- Revocar (o rechazar una solicitud) desde `PENDING` o `APPROVED`: borra en la misma transacción las sesiones abiertas
  desde ella (además, `getCurrentUser` ya rechazaba sesiones de computadoras no aprobadas). Se puede renombrar mientras
  no esté revocada. Todo condicional y en la bitácora.
- `npm run dev:aprobar-computadoras` queda solo para desarrollo; acepta un correo para aprobar solo las de esa cuenta
  (lo usan las pruebas de navegador, que corren en paralelo).
### 2026-11-27 — Cancelación de salida, retorno y administración de choferes (#46, #13)
- Cancelación de salida y retorno (#46): validación estricta de muelle (ctorDockId) en cancelación, salida de retorno y consulta de abordajes, auditoría obligatoria con uditLogger y uso de prismaAuditLogger compartido en la acción del detalle.
- Choferes (#13): casos de uso (list-drivers, update-driver, ssign-driver-to-vessel, unassign-driver), repositorio Prisma y vistas /admin/choferes y /admin/choferes/[id] protegidas con 
equireRole("ADMIN", "SUPERADMIN").
  (lo usan las pruebas de navegador, que corren en paralelo).

### 2026-11-27 — Cancelación de salida, retorno y administración de choferes (#46, #13)
- Cancelación de salida y retorno (#46): validación estricta de muelle (`actorDockId`) en cancelación, salida de retorno
  y consulta de abordajes, auditoría obligatoria con `auditLogger` y uso de `prismaAuditLogger` compartido en la acción
  del detalle.
- Choferes (#13): casos de uso (`list-drivers`, `update-driver`, `assign-driver-to-vessel`, `unassign-driver`),
  repositorio Prisma y vistas `/admin/choferes` y `/admin/choferes/[id]` protegidas con
  `requireRole("ADMIN", "SUPERADMIN")`.
### 2026-11-26 — Fila y salidas (#43) y choferes (#13)
- Fila y salidas (#43): se incorporaron la validación de muelle en `enqueueDeparture`, el bloqueo de muelle con `FOR UPDATE` dentro de transacciones, el registro en bitácora de auditoría (`DEPARTURE_ENQUEUED`, `DEPARTURE_BOARDING_STARTED` y `DEPARTURE_BOARDING_CLOSED`) y pruebas de integración con chofer real.
- Choferes (#13): se implementaron los casos de uso (`list-drivers`, `update-driver`, `assign-driver-to-vessel`, `unassign-driver`), el repositorio Prisma (`PrismaDriverRepository`) y las vistas de administración en `/admin/choferes` y `/admin/choferes/[id]` protegidas con `requireRole("ADMIN", "SUPERADMIN")`.

### 2026-11-22 — Tarifas con vigencia (#14)
- Se agregaron reglas de dominio para categorías y tipos de vehículo, y casos de uso para establecer tarifas, consultar las vigentes y recuperar su historial.
- El repositorio Prisma cierra la tarifa anterior y crea la nueva dentro de la misma transacción; la restricción PostgreSQL `fares_no_overlap` sigue siendo la última defensa contra traslapes.
- La pantalla `/admin/tarifas` permite configurar los precios de lancha, peatón y cada tipo de vehículo del transbordador, ver las vigencias y consultar el historial. Página y acción validan el rol `ADMIN`.
- Las tarifas seed se conservan como aproximadas hasta la visita de campo.

### 2026-11-27 — Escaneo del QR: cobro y lugar en una sola transacción (#44)
- `/admin/taquilla`: el admin escanea con la cámara (html5-qrcode 2.3.8, cargada solo al abrirla) o con el lector USB,
  que escribe el QR en un campo y presiona Enter. El muelle y la computadora salen de la sesión (`getCurrentStaffPost`:
  la computadora debe seguir aprobada y ser del muelle del admin), nunca del formulario.
- `createBoardWithQr` (`src/application/boarding/`): verifica el QR fuera de la transacción (rechazos a la bitácora
  como `BOARDING_QR_REJECTED`) y dentro de **una** transacción (`PrismaBoardingStore`, `ReadCommitted`): bloquea la
  salida que aborda (`SELECT … FOR UPDATE OF d`), revisa cupo y espacio del vehículo, calcula la tarifa con la Strategy
  de #15, revisa el saldo (dice cuánto falta), crea la venta `QR_BALANCE`, cobra `FARE_CHARGE` con el monedero de #37
  y crea el abordaje con lugar consecutivo (mayor lugar usado + 1, porque los cancelados no se renumeran), credencial y
  paso de tiempo. Si la salida se llena se cierra y pasa a abordar la siguiente de la fila del muelle.
- Errores con códigos estables: `NO_DEPARTURE_BOARDING`, `DEPARTURE_FULL`, `ALREADY_BOARDED`, `QR_REJECTED`,
  `QR_ALREADY_USED` (índice único credencial + paso de tiempo), `INSUFFICIENT_BALANCE` (con el faltante),
  `VEHICLE_CHOICE_REQUIRED` (el admin elige el vehículo y se reintenta con el mismo QR), `VEHICLE_SPACE_FULL`,
  `VEHICLE_NOT_ALLOWED` (lancha), `PASSENGER_NOT_ACTIVE`.
- Decisión: la tarifa usa **una sola** regla de descuento, `isDiscountActive` de `domain/account` (la de #18). Un
  descuento aprobado sin fecha de vencimiento no se aplica.
- Pruebas: 20 escaneos simultáneos sobre 10 lugares dan exactamente 10 abordajes, 10 cobros y lugares 1 a 10 (sin el
  bloqueo la prueba falla); el mismo QR dos veces al mismo tiempo, o en dos muelles, se cobra una sola vez; si falla un
  paso a la mitad el saldo no cambia. Playwright: QR inventado, cobro con lugar 1, QR repetido y aviso al pasajero.
- Integrado con la fila (#43): bloquea primero el muelle y luego la salida (el mismo orden que la fila) y pasa la
  siguiente con `pickNextInQueue` / `reorderQueue`. Pendiente: aplicar el horario de servicio (#47) al escanear.

### 2026-11-27 — Venta en taquilla y cancelación de abordajes (#45)
- `/admin/taquilla` conserva el escaneo QR y añade la venta de varios boletos en efectivo, hasta el máximo
  `max_tickets_per_sale`. Cada venta agrupa sus abordajes, tarifas vigentes, lugares consecutivos y códigos de boleto.
- Venta y escaneo bloquean el mismo muelle y salida antes de validar cupo; el registro de venta, boletos, bitácora y
  ocupación se confirma o revierte como una sola transacción.
- La cancelación requiere motivo y solo aplica antes de iniciar/finalizar el viaje: marca `CANCELLED`, libera el lugar
  y, según el pago original, acredita `REFUND` al monedero o registra el monto devuelto en efectivo con referencia al
  turno de caja en la bitácora inmutable. El cambio y sus registros son transaccionales.
- Revisión del PR #80: la lista de cancelables solo consulta salidas `BOARDING`/`BOARDING_CLOSED` y devuelve como
  máximo 100; el motivo está ligado explícitamente a su etiqueta y la interfaz confirma la cancelación, filtra el
  abordaje y lo marca cancelado en el comprobante de venta.
- Revisión final del PR #80 (2026-11-30): la acción de `useActionState` avisa al componente padre antes de que la
  revalidación quite el formulario; una prueba E2E vende dos boletos, cancela uno y verifica mensaje, comprobante y
  ocupación.

### 2026-11-27 — Consulta de la bitácora (#69)
- `/superadmin/bitacora` (solo `SUPERADMIN`): tabla de 50 registros por página, la más reciente primero, con fecha en
  hora de México, usuario, acción (con nombre en español), sobre qué, computadora y detalle.
- Filtros en la dirección (`usuario`, `accion`, `desde`, `hasta`, `pagina`), validados con Zod uno por uno. Lo
  inválido se ignora y se avisa, así que un enlace alterado nunca truena la página. "Hasta" incluye todo su día
  (México es UTC-6 todo el año).
- El detalle oculta en cualquier nivel las llaves que parezcan contraseña, token, secreto, hash, cookie o tarjeta.
- La base ya impedía modificar o borrar (trigger `audit_logs_immutable`); ahora una prueba de integración lo confirma.
- Lo que hoy registra la bitácora (RF-122): inicios y cierres de sesión, rechazos, registro, contraseñas, cuentas del
  personal, computadoras, recargas, reembolsos, ajustes, tarifas, embarcaciones, fila y salidas. Con el #67 ya se
  registran el cobro del cruce y el QR rechazado; faltan las de choferes (#66) y cancelaciones (#59), que llegan con sus PRs.

  ### 2026-11-27 — Notificaciones al pasajero (#74)
- **Dominio y aplicación (`src/domain/notifications/`, `src/application/notifications/`):** reglas puras y casos de uso para crear notificaciones individuales, difundir avisos publicados o suspensiones de servicio a pasajeros activos con notificaciones habilitadas (RF-107), construir mensajes de salida cancelada con reembolso (RF-108), listar notificaciones separadas en no leídas/leídas con contador, marcar una o todas como leídas y actualizar preferencias (RF-109).
- **Integración con recargas (RF-106):** `PrismaWalletRepository.move` crea automáticamente una notificación `RECHARGE_CREDITED` dentro de la misma transacción cada vez que se acredita una recarga (`TOPUP_CASH` o `TOPUP_ONLINE`) a un pasajero con `notificationsEnabled = true`.
- **Interfaz y API:**
  - `GET / PATCH /api/pasajero/notificaciones`: consulta no leídas/leídas con contador y marca individual o masivamente como leídas.
  - `/pasajero`: componente `NotificationsCenter` con contador de sin leer, listas separadas de no leídas y leídas, botones de lectura y actualización cada 10 s.
  - `/pasajero/cuenta`: interruptor `NotificationPreferencesForm` (RF-109) que actualiza `users.notifications_enabled` y guarda `NOTIFICATION_PREFERENCES_UPDATED` en `audit_logs` en la misma transacción.
- **Pruebas:** unitarias en dominio y casos de uso (>86 % cobertura), integración en PostgreSQL (`tests/integration/notifications-repository.test.ts`) y E2E en Playwright (`tests/e2e/notificaciones.spec.ts`).
### 2026-11-27 — Recarga en línea con Mercado Pago (#38, implementación lista)
- Se fijó `mercadopago` 3.6.2 y se documentaron las credenciales de prueba (`MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET`).
- El pasajero inicia Checkout Pro con un pago `PENDING` e idempotencia; el webhook valida `x-signature`, consulta el
  pago por ID y, dentro de una transacción, confirma el estado, acredita `TOPUP_ONLINE` y registra
  `TOPUP_ONLINE_CONFIRMED`. Las notificaciones inválidas o inconsistentes se registran como `WEBHOOK_REJECTED`.
- `/pasajero/saldo/recargar` valida el rol, consulta límites configurados, muestra el estado de ese pasajero y actualiza
  automáticamente los pagos pendientes. La prueba de integración verifica que notificaciones aprobadas concurrentes
  acreditan una sola vez. Implementación en `feature/38-recarga-en-linea`, pendiente PR y revisión.

### 2026-11-27 — Mapa en vivo (#72)
- `/pasajero/mapa` (enlace "Ver el mapa en vivo" en el inicio) y `/admin/mapa` (el admin ve además la ocupación,
  RF-081). Muelles y embarcaciones en tránsito sobre un mapa de **OpenStreetMap** con **MapLibre 6.18.0** (versión fija,
  gratuito y sin llave; se muestra el crédito que pide su licencia).
- Se actualiza cada 7 s sin recargar (RF-078) desde `GET /api/mapa`, que exige sesión y no trae datos personales (ni
  chofer ni pasajeros).
- **Llegada estimada (RF-079):** con ubicación reciente y en movimiento (≥ 2 km/h), distancia que falta al muelle entre
  la velocidad; si no, hora de salida más `crossing_minutes`.
- **Sin señal (RF-080):** una ubicación con más de 60 s se marca "Sin señal reciente · última ubicación hace X min".
- Coordenadas basura del celular se descartan.
- Debajo del mapa hay una **lista accesible** con la misma información; si el equipo no soporta WebGL, la lista
  sigue funcionando.
- La consulta toma la **última** ubicación de cada salida en tránsito con un `LEFT JOIN LATERAL` sobre el índice
  `trip_locations(departure_id, recorded_at)`.
- **El GPS del chofer (#49) todavía no existe:** `npm run dev:simular-viaje` simula una lancha que cruza en 2 minutos
  (también sirve para la demo). El #49 solo tiene que insertar en `trip_locations` y el mapa ya lo muestra.
- MapLibre 6 no encuentra su worker con el empaquetado de Next.js. `scripts/copy-maplibre-worker.mjs` lo copia a
  `public/vendor/` antes de `dev` y `build`; esa carpeta va en `.gitignore` y fuera del lint.
- **Hallazgo:** las coordenadas de los muelles del seed caen en el centro de Coatzacoalcos, sobre tierra. Hay que
  tomarlas reales en la visita de campo.

### 2026-11-29 — Revisión del PR #81: reintentos de pago y dependencias
- Un mismo `external_reference` puede tener distintos intentos de pago: mientras el registro local no esté `APPROVED`,
  cada notificación verificada actualiza el `providerPaymentId` y el estado. Así un intento rechazado o pendiente no
  impide acreditar un reintento aprobado.
- Si llega otra aprobación con un ID distinto después de acreditar, no se vuelve a abonar; se registra
  `WEBHOOK_REJECTED` con motivo `DOUBLE_PAYMENT_REFUND_NEEDED` para que se gestione el reembolso.
- Se integró `develop` (incluye las dependencias de componentes del #79), se conservaron todas las dependencias en
  `package.json` y se regeneró `package-lock.json` con `npm install`.

### 2026-11-30 — Revisión del PR #81: reenvíos de pagos devueltos
- Si la recarga local está `REFUNDED`, un webhook aprobado se rechaza y registra `WEBHOOK_REJECTED` con motivo
  `PAYMENT_ALREADY_REFUNDED`; nunca vuelve a acreditar el monedero. Se cubre con pruebas unitarias y de integración.

### 2026-12-02 — Rediseño del frontend (rama `feature/rediseno-frontend`)
- **Objetivo:** que la app se vea y se sienta como producto terminado: diseño móvil primero (375 px), identidad visual
  del logo, alto contraste para uso al sol en el muelle y accesibilidad (WCAG AA, áreas táctiles ≥ 44 px y lectores de
  pantalla), aplicando las guías UI/UX Pro Max y Emil Kowalski.
- **Decisiones:**
  - Se mantienen las fuentes **Atkinson Hyperlegible** + **Space Grotesk** y los colores del logo (`--brand`, `--sea`,
    `--sky`, `--sun`) por encima de lo que propuso `design-system/paso-de-lanchas/MASTER.md`.
  - Animaciones exclusivamente con `transform` y `opacity` (curva `--ease-snappy`, duraciones cortas, sin `transition: all`),
    respetando `prefers-reduced-motion` y sin animar actualizaciones periódicas ni acciones repetitivas.
  - Skeletons de carga en toda la app (`src/components/ui/skeleton.tsx`) en lugar de textos visibles de `"Cargando…"`,
    conservando el anuncio de estado solo para lectores de pantalla (`SkeletonRegion`).
  - Se quitó la flecha `⇄` de los textos visibles (`"Coatzacoalcos y Villa Allende"`) y los códigos internos `(RF-…)` de
    las descripciones visibles al pasajero.
- **Pantallas rediseñadas hasta ahora:** login (`9209ef7`), pantallas de cuenta con `AuthShell` y pantalla inicial
  pública con marquee del logo y `TypewriterText` + skeletons globales (`5934821`), y el tablero inicial del pasajero
  (`/pasajero`, sus tarjetas de abordaje, avisos, notificaciones, tablero de muelles en vivo, accesos rápidos, skeleton
  a medida y barra inferior `BottomNav` con safe-area).
- **Hallazgo en pruebas E2E:** la suite completa de Playwright con 4 workers sobre `next dev` en Windows satura la
  compilación bajo demanda y provoca tiempos de espera aleatorios (> 30 s en rutas como `/admin`) aunque cada archivo
  pasa por separado; con `--workers=2` bajan las fallas (de 6 a 3) pero no desaparecen; falta probar contra build de producción (pendiente de resolver).
- **Avisos del servicio en `/pasajero`:** con muchos avisos vigentes la página medía más de 13 000 px y enterraba el mapa,
  los muelles y los accesos. Se muestran las suspensiones y los 2 avisos más recientes; el resto queda en un `<details>`
  "Ver N avisos más" (sin JavaScript, accesible con teclado).
- **Ronda full-stack de rediseño y operación realista (2026-12-02):**
  - **Inicio público `/`:** fondo de marca con degradado marino y capas con parallax suave (rAF + lerp directo sobre refs,
    quieto en táctil o `prefers-reduced-motion`) y botones con escala al pasar el puntero (`@media (hover: hover) and (pointer: fine)`).
  - **Mapa en vivo como atractivo principal en `/pasajero`:** incrustado directamente en el inicio (~360 px de alto) con
    coordenadas reales de OpenStreetMap (`src/domain/map/crossing-route.ts`), girado con el rumbo de la ruta (≈ 37°,
    Coatzacoalcos abajo y Villa Allende arriba), línea punteada de cruce, marcadores con color/código/pulso, interpolación
    suave entre consultas y popup accesible con detalles (sin exponer datos personales: solo nombre de pila del chofer).
  - **Íconos de avisos en BD:** enum `AnnouncementIcon` (`announcement_icon`) y columna `announcements.icon` (migración
    `20261202190000_icono_de_avisos`), selector accesible con vista previa en `/admin/avisos`, ilustraciones SVG animadas
    y parpadeo de atención cada 5 minutos.
  - **Notificaciones fuera del inicio y nueva barra inferior:** pantalla dedicada `/pasajero/notificaciones`, endpoint
    ligero `GET /api/pasajero/notificaciones/no-leidas`, y barra inferior de 6 ítems (`Inicio`, `QR`, `Vehículos`, `Saldo`,
    `Notificaciones` con insignia viva 1–9 / `+9`, `Cuenta`; se retira `Mapa`). El 2026-12-03, por decisión del PO, Notificaciones
    queda solo con la campana (a 375 px el texto se cortaba); el nombre sigue para lectores de pantalla (`iconOnly` en
    `BottomNav`) y las demás etiquetas suben de 9.5 px a 11 px.
  - **Datos confirmados y demo en vivo:** capacidad de lanchas confirmada en 40 pasajeros y transbordador en 12 autos y
    10 motos; coordenadas reales en `prisma/seed.ts`; nuevo script `npm run dev:demo` que limpia datos de prueba sin
    tocar `audit_logs`, crea un escenario realista y simula viajes en vivo con `startTrip`, `recordLocation` y `finishTrip`.

### 2026-12-03 — Rediseño del QR del pasajero
- **Pantalla `/pasajero/qr` rediseñada:** encabezado con botón circular `"Volver al inicio"` (44 px) y título `"Mi QR para abordar"`, selector segmentado `"¿Cómo viajas?"` (`Peatón (lancha)` / `Con vehículo`), lista de vehículos registrados del pasajero con tarjetas ≥ 56 px, tarjeta del QR de alto contraste con nombre, categoría vigente, tarifa aplicable, cuenta regresiva con barra (`scaleX`) y cross-fade corto al renovarse cada 30 s, aviso verde de funcionamiento sin internet y franja de estado `"Sin conexión · tu QR sigue funcionando"`.
- **Vehículo dentro del QR y validación en servidor:** el payload mantiene `PL1.<credencial>.<código6>` y añade el sufijo opcional `.V<uuidSinGuiones>` (32 caracteres hexadecimales, seguro para lectores USB). El vehículo **no** va firmado por el TOTP (`verifyQr` sigue validando únicamente la firma TOTP); en cambio, `boardWithQr` infiere modo `VEHICLE` y valida dentro de la misma transacción (`SELECT … FOR UPDATE`) que el vehículo existe, está activo y pertenece al pasajero del QR. La taquilla resalta tipo y placas en la confirmación para que el administrador lo verifique a la vista.
- **Datos guardados en el dispositivo para funcionar sin red:** `src/lib/qr-storage.ts` guarda en IndexedDB (bajo prefijo `qr:*`, que se limpia al cerrar sesión) la credencial TOTP, la última elección de viaje/vehículo, la lista de vehículos (`GET /api/pasajero/vehiculos`), la categoría y la tarifa vigente.
- **Confirmación de abordaje en vivo (`"¡Listo, abordaste!"`):** mientras `/pasajero/qr` está abierta con internet, consulta `GET /api/pasajero/abordaje` cada ~4 s. Al detectar un abordaje nuevo, cambia a la vista de confirmación (lugar asignado, embarcación, sentido, nombre de pila del chofer, cobro, saldo restante, vehículo si aplica, ocupación y estimado de salida) con entrada animada corta (respetando `prefers-reduced-motion`), vibración breve y enlace `"Seguir mi lancha en el mapa"` hacia `/pasajero#mapa-en-vivo` con scroll suave. Si el pasajero ya tenía un abordaje vigente antes de abrir `/pasajero/qr`, se muestra un aviso compacto con enlace `"Ver detalle"` sin bloquear el QR.

### 2026-12-03 — Íconos de vehículos y sección de saldo
- **Íconos de vehículos por tipo y color (`vehicle-appearance.ts` + `VehicleIcon`):** el color del vehículo sigue capturándose como texto libre y se normaliza en dominio puro (sin acentos ni mayúsculas) contra una paleta legible de colores comunes en México (priorizando tonos compuestos como `"rojo vino"` o `"azul marino"` sobre el color base), indicando si es claro para aplicar contorno de contraste en vehículos blancos/claros y cayendo en un tono neutro de marca cuando no se reconoce. Las siluetas SVG de perfil (`CAR`, `PICKUP`, `MOTORCYCLE`, `BICYCLE`) se usan en `/pasajero/vehiculos` (lista y vista previa en vivo), `/pasajero/qr`, la confirmación `"¡Listo, abordaste!"` y la verificación visual de `/admin/taquilla`.
- **Saldo y movimientos (`/pasajero/saldo`):** rediseñado con tarjeta de marca `"Saldo actual"`, chips de filtro accesibles (`aria-pressed`) aplicados en servidor mediante `?tipo=` para conservar paginación exacta, agrupación por día (`Hoy`, `Ayer` o fecha corta en `America/Mexico_City`), datos de cruce enriquecidos desde el repositorio (embarcación, destino y lugar) y filas expandibles con folio y enlace al comprobante `/movimientos/[id]`.
- **Recarga en línea (`/pasajero/saldo/recargar`):** montos rápidos filtrados por los límites vigentes + campo `"Otro monto"` (`name="amount"`), estimado de viajes con la tarifa general vigente y redirección real a Checkout Pro de Mercado Pago (sin botones simulados). Los errores de configuración se traducen a un mensaje claro para el pasajero sin exponer variables internas. Al volver con `?paymentId=…`, se muestran las vistas dedicadas de `"Recarga acreditada"` (con nuevo saldo, monto, folio y fecha), `"Estamos confirmando tu pago"` (con actualización automática) y `"El pago no se aprobó"` (con saldo intacto y reintento).
- **Objetos planos hacia componentes de cliente:** se mantiene y extiende la convención de convertir instancias de `Money` y `Date` a valores planos en los componentes de servidor (`TopUpLimitsView`, `WalletTransactionRowView`, `VehicleCardView`) antes de pasarlos a componentes `"use client"`.

### 2026-12-03 — Rediseño de administración (parte 1: operación diaria)
- **Inventario previo (`docs/rediseno/admin-inventario.md`):** se contrastaron las 7 pantallas operativas del prototipo (`AdminEscaneo`, `AdminVenta`, `AdminListaPasajeros`, `AdminOperacion`, `AdminRecarga`, `AdminCorte`, `AdminReportes`) contra lo existente en `src/app/admin/**` para garantizar que no se pierde ninguna función ya implementada (como la cancelación de abordajes en taquilla, el servicio extraordinario, los incidentes o el tablero del día por muelle).
- **Marco de administración (`/admin/layout.tsx` y `/admin`):** barra superior azul marino (`--brand`) con insignia del muelle del administrador, nombre de la computadora autorizada, usuario y botón `"Cerrar sesión"` (`LogoutButton variant="topbar"`), navegación lateral agrupada en escritorio (**Operación diaria**, **Gestión**, **Análisis**) y barra horizontal en tablet/móvil conservando `nav[aria-label="Navegación principal"]`. El inicio `/admin` reemplaza el placeholder por un tablero vivo del turno del muelle (ocupación actual, fila, viajes en tránsito con alerta si exceden `max_trip_minutes`, KPIs del día, efectivo del turno, avisos activos y accesos rápidos).
- **Taquilla (`/admin/taquilla`):** escaneo de QR con foco automático y sin animaciones lentas en acciones repetitivas de teclado/lector USB; venta en efectivo rediseñada con contadores `−/+` por categoría vigente, cálculo de cambio en cliente, boletos imprimibles (`@media print`) y botón `"Nueva venta"`; se conserva la lista de abordajes activos de la salida con cancelación y reembolso transaccional.
- **Operación y lista de pasajeros (`/admin/operacion` y `/admin/operacion/[id]`):** layout en dos columnas con alerta de tiempo de abordaje excedido, barra de ocupación, fila reordenable, viajes en tránsito con respaldo del admin y lista de espera; en `/admin/operacion/[id]`, filtros (`Todos`, `Con QR`, `Boleto en efectivo`, `Con descuento`), `VehicleIcon`, teléfonos enmascarados (`maskPhone`, LFPDPPP), impresión y descarga CSV protegida (`GET /api/admin/salidas/[id]/pasajeros.csv`).
- **Recargas y corte de caja (`/admin/recargas` y `/admin/caja`):** búsqueda de pasajero también por código QR (`PL1.…`), montos rápidos, cálculo de cambio, comprobante imprimible y lista de últimas recargas del turno; en `/admin/caja`, conteo de efectivo declarado con diferencia en vivo, explicación obligatoria cuando hay faltante/sobrante persistida en `cash_shifts` (`counted_cash` y `difference_note`, migración `20261203120000_conteo_corte_de_caja`) y en `audit_logs`, tabla de movimientos en efectivo del turno y exportación CSV (`GET /api/admin/caja/corte.csv`).
- **Reportes (#75, `/admin/reportes`):** nuevo módulo completo en arquitectura limpia (`src/domain/reports/`, `src/application/reports/`, `src/infrastructure/reports/`) con rangos en hora de México (`today`, `7d`, `month`, `custom`), RBAC en servidor (el `ADMIN` queda fijo a su muelle; `SUPERADMIN` puede ver ambos o elegir muelle), comparación con periodo anterior, gráficas SVG propias accesibles (barras por día, barras por hora pico y barra apilada por forma de pago) con tablas equivalentes para lectores de pantalla, impresión y exportación CSV (`GET /api/admin/reportes/export.csv`).

### 2026-12-03 — Rediseño de administración (parte 2: gestión) y arqueo ciego
- **Decisión del PO — Arqueo ciego en corte de caja (`/admin/caja`):** para fortalecer el control real de efectivo en taquilla, el administrador ya **no ve el efectivo esperado** ni los montos de los movimientos mientras el turno está abierto (tampoco en el KPI de `/admin` ni en `corte.csv`, que solo exporta turnos cerrados). El campo «Efectivo contado en caja» inicia vacío; al enviar, `createCloseCashShift` + `evaluateBlindCount` (`src/application/cash/cash-desk.ts`) comparan en servidor contra el esperado: si cuadra cierra directo; si hay faltante (rojo) o sobrante (verde) revela los montos y exige explicación obligatoria antes de cerrar.
- **Flota (`/admin/flota`, `/admin/flota/nueva`, `/admin/flota/[id]`):** tarjetas KPI por estado, ícono SVG `VesselIcon` coherente con `VehicleIcon`, muestra de color, chofer asignado y estado operativo en vivo (`En tránsito`, `Abordando`, `En fila`), selector visual de tipo y capacidades por tipo de vehículo, y regla en dominio/repositorio que impide sacar de servicio o poner en mantenimiento una embarcación en tránsito (con bitácora atómica).
- **Choferes (`/admin/choferes` y `/admin/choferes/[id]`):** lista con iniciales, estado de cuenta, indicador «En viaje» y conteo de viajes del día en hora de México; detalle con asignación/retiro de embarcaciones activas e historial de últimos viajes del chofer.
- **Tarifas (`/admin/tarifas`):** tarjetas vigentes de lancha y transbordador (con `VehicleIcon`), cambio inmediato o programado con fecha de inicio (`validFrom`), paso de confirmación **Antes → Después** antes de guardar y columna «Registró» en el historial.
- **Descuentos (`/admin/descuentos`):** vista maestro-detalle con filtros (`Pendientes`, `Aprobados vigentes`, `Por vencer` en ≤ 30 días, `Rechazados / vencidos`) y por tipo (`Estudiante`/`INAPAM`), accesos rápidos de vigencia (`6 meses`, `1 año`), credencial ampliable y bitácora en la misma transacción de aprobación/rechazo.
- **Horario de servicio y avisos (`/admin/avisos`):** se unifican la edición del horario semanal del muelle del administrador (`update-service-hours`, tabla `service_hours` sin requerir migración), la suspensión de servicio (`set-service-suspension`) y el servicio extraordinario (#47) junto a los avisos a pasajeros (#73) con selector de íconos de clima y vista previa, conservando la ruta y elementos verificados por `avisos.spec.ts`.
- **Mapa en vivo del administrador (`/admin/mapa`):** mismo mapa girado del pasajero en diseño de 2 columnas con lista lateral de embarcaciones en tránsito (llegada estimada, chofer, barra de ocupación) y alerta roja cuando un viaje supera `max_trip_minutes`.

### 2026-12-04 — Rediseño del chofer
- **Inventario previo (`docs/rediseno/chofer-inventario.md`):** se contrastaron `ChoferEmbarcaciones.dc.html` y `ChoferViaje.dc.html` contra la implementación de `#49` para conservar intacta toda la lógica probada (RBAC `DRIVER`, transacción de inicio/cierre, `createReturnDeparture`, `POST /api/chofer/ubicacion` con tope por minuto, cola sin conexión y Wake Lock) y completar las piezas faltantes en frontend y backend.
- **Ergonomía para uso en la lancha:** botones principales de ≥ 64 px (`Iniciar viaje` azul marino y `Terminar viaje` rojo `#a32020`), alto contraste pensado para luz solar directa, `tabular-nums` en cronómetro y aforos, confirmaciones explícitas antes de acciones irreversibles (lugares libres al iniciar y advertencia si el viaje dura menos del 40 % de `crossing_minutes` al terminar) y cero interacciones dependientes de hover.
- **Actualización ligera y viajes del día:** nuevo endpoint `GET /api/chofer/embarcaciones` (`requireApiRole("DRIVER")`, `Cache-Control: no-store`) que reutiliza `listMyVessels` y el nuevo caso de uso `listDriverTodayTrips` (solo viajes finalizados del chofer en el día actual en `America/Mexico_City`). La pantalla «Mis embarcaciones» consulta cada 10 s solo cuando está visible para reflejar la ocupación en vivo sin recargar.
- **Mini mapa SVG sin consumo de datos:** en «Viaje en tránsito» se eligió un mini mapa SVG proyectado desde el trazo real `CROSSING_ROUTE_POINTS` (`src/domain/trips/crossing-progress.ts`) en lugar de descargar mosaicos de MapLibre, porque no consume datos móviles extra y sigue mostrando el progreso (`%` y `quedan ~N min`) incluso si la señal se interrumpe en el río.
- **Vista «Viaje terminado» con datos reales:** `finishTripAction` devuelve un objeto plano `FinishedTripSummary` con duración real del servidor, pasajeros y los datos de la salida de regreso creada por `createReturnDeparture` (muelle, posición o abordaje inmediato y rumbo `{origen} → {destino}`), eliminando cualquier botón simulado del prototipo.

### 2026-12-04 — Rediseño de la superadministración
- **Inventario previo (`docs/rediseno/superadmin-inventario.md`):** se contrastaron `SuperCuentas.dc.html`, `SuperComputadoras.dc.html` y `SuperBitacora.dc.html` contra la implementación de `#41`, `#42` y `#69` para conservar intactas todas las reglas de seguridad (RBAC `SUPERADMIN`, aislamiento de superadmins y pasajeros, computadora de admin solo en su muelle, bitácora transaccional e inmutable).
- **Decisión de seguridad — Invitación por enlace de un solo uso (sin contraseñas por correo):** enviar contraseñas en texto claro por correo electrónico expone las credenciales en buzones, reenvíos y logs SMTP. Al crear una cuenta del personal (`createStaffAccount`) o restablecer acceso (`resetStaffPassword`), el sistema genera un token de un solo uso reutilizando `auth_tokens` (`purpose: PASSWORD_RESET`) y `/recuperar/[token]` (vigencia de **48 horas** para invitaciones y **30 minutos** para restablecer; se invalida al usarse o al emitir otro), y manda el correo «Activa tu cuenta de Paso de Lanchas» / «Restablece tu acceso · Paso de Lanchas». La cuenta se muestra como **Pendiente de primer acceso** hasta que la persona define su contraseña.
- **Respaldo si el correo falla:** si el servidor SMTP (Brevo) está caído o sin configurar, la cuenta igualmente queda creada (o restablecida con sus sesiones cerradas) y se devuelve **una sola vez** en pantalla la contraseña temporal (`must_change_password = true`) junto con un aviso explícito y registro `STAFF_EMAIL_FAILED` en la bitácora, para que el superadministrador pueda entregarla en persona sin bloquear la operación del muelle.
- **Resumen seguro del navegador en solicitudes de computadora:** se agregó `authorized_devices.client_info VARCHAR(80)` (migración `20261204120000_info_navegador_computadora`) poblado por `summarizeUserAgent` (ej. «Chrome en Windows») en lugar de guardar el `User-Agent` completo, evitando almacenar huellas digitales o cadenas largas sin necesidad.
- **Bitácora categorizada y exportación CSV:** se incorporó `auditActionCategory` (mapeo puro cubriendo todas las acciones registradas en `Accesos`, `Dinero`, `Operación` y `Configuración`), resúmenes legibles en español (`summarizeAuditDetails`) con JSON saneado expandible, resolución de equipo (`auditDeviceDisplay`) y descarga CSV protegida en `GET /api/superadmin/bitacora/export.csv` (`requireApiRole("SUPERADMIN")` + `csvCell`).

### 2026-12-04 — Seguridad, reglas y archivos
- **Validación de lista blanca con Zod en toda entrada:** se centralizaron los validadores puros en `src/domain/shared/validators.ts` (nombres, correos, celulares mexicanos, placas, montos, textos cortos/largos sin caracteres de control ni etiquetas HTML, fechas, UUID, enteros con rango y política de contraseñas), unificados en Server Actions, rutas API, casos de uso, `searchParams` y formularios (`docs/rediseno/validaciones.md`).
- **Un solo boleto con descuento por viaje en curso (decisión del PO):** un pasajero con descuento vigente (Estudiante o INAPAM) solo puede tener **un** abordaje con descuento activo a la vez (abordaje no cancelado y salida que no esté `FINISHED` ni `CANCELLED`). Si vuelve a abordar antes de que termine ese viaje, se cobra tarifa `GENERAL` y se avisa tanto en taquilla como en `"¡Listo, abordaste!"` (`"Descuento ya en uso en otro viaje en curso; se cobró tarifa general"`). La regla vive en `src/domain/boarding/discount-eligibility.ts` y se aplica dentro de la transacción de `boardWithQr` bloqueando la fila del pasajero (`SELECT … FOR UPDATE`) para impedir que dos escaneos simultáneos otorguen dos descuentos. La venta en efectivo en taquilla no cambia.
- **Validación manual de credenciales de descuento (decisión de negocio y LFPDPPP):** no existe un algoritmo confiable ni un servicio público para validar credenciales INAPAM o escolares; además contienen datos personales sensibles protegidos por la LFPDPPP. Por eso la validación la sigue haciendo un administrador y el sistema solo le facilita la revisión segura. Las credenciales aprobadas/rechazadas/vencidas se conservan por ahora en almacenamiento privado mientras se define un plazo formal de borrado conforme a LFPDPPP.
- **Archivos privados en Vercel Blob (`@vercel/blob` 2.9.0):** se introdujo el puerto `FileStorage` con `VercelBlobStorage` (`access: "private"`, nombres UUID por carpeta `credentials/`, `vehicles/`, `profiles/`) y `LocalFileStorage` (`uploads/` en local/pruebas; en producción sin `BLOB_READ_WRITE_TOKEN` falla con mensaje claro). Todas las imágenes se validan por **magic bytes** (JPEG, PNG o WebP, máximo 5 MB), ignorando extensión y `Content-Type` del navegador. Las fotos de vehículos dejan de aceptar URLs externas (ahora suben archivo desde cámara/galería y se sirven por `/api/vehiculos/[id]/foto` para dueño y admin/superadmin, borrando la anterior al cambiar/eliminar), y se habilitó la foto de perfil en `/pasajero/cuenta` (`/api/pasajero/perfil/foto`, visible en el avatar de `/pasajero`).
- **Mercado Pago listo para dinero real:** `MP_MODE` (`"sandbox"` | `"production"`, por defecto `"sandbox"`) exige correspondencia estricta con el prefijo del token (`TEST-` vs `APP_USR-`) y selecciona `sandbox_init_point` o `init_point`, manteniendo firma HMAC, consulta directa al API de Mercado Pago, verificación exacta de monto/moneda, idempotencia y protección contra doble abono o reenvío de pagos reembolsados.
- **Verificación de correo directa a `/login`:** `/verificar-correo?token=…` confirma el correo en servidor y redirige sin conservar el token en la URL hacia `/login?verificacion=…`, mostrando el aviso justo arriba de `"Iniciar sesión"` y permitiendo pedir otro enlace si venció o ya se usó.
- **Confirmaciones accesibles y sesión del personal:** se creó `ConfirmDialog` sobre `<dialog>` nativo para todos los `"Cerrar sesión"`, `"Cambiar contraseña"` y `"Restablecer contraseña"`. Además, por decisión del PO, la cookie de sesión del personal (`ADMIN`, `SUPERADMIN`, `DRIVER`) es ahora cookie de sesión del navegador (sin `expires`/`maxAge`) para pedir credenciales al cerrar el navegador, conservando las 12 h/inactividad en servidor, los 30 días del pasajero y la cookie persistente de computadora autorizada.

### 2026-12-04 — Ronda B de rediseño del pasajero
- **Ola en la barra del QR (`/pasajero/qr`):** el progreso de los 30 s del código TOTP se muestra como agua con cresta de ola SVG que se desplaza en bucle con `transform: translateX` (`.qr-wave` en `globals.css`), mantiene `role="progressbar"` y `aria-valuenow`, cambia suavemente a tono ámbar sin parpadeo cuando faltan ≤ 5 s y queda quieta bajo `prefers-reduced-motion: reduce`.
- **Personalidad marítima (`BoatButton` y `BoatLink`):** botón principal en `src/components/ui/boat-button.tsx` con silueta de casco de lancha (popa recta, proa en punta hacia la derecha, línea de flotación sutil y balanceo de 120 ms al presionar sin recortar el área táctil ni el anillo `focus-visible`), aplicado exclusivamente en `SubmitButton` y `"Mostrar mi QR"`.
- **Formularios con botón deshabilitado hasta ser válidos (`useFormValidity`):** hook en `src/components/forms/use-form-validity.ts` basado en `form.checkValidity()` (eventos `input`, `change`, `animationstart` y `requestAnimationFrame` al montar). `SubmitButton` se muestra gris y deshabilitado con ayuda `"Completa los campos obligatorios para continuar."` (`aria-describedby`) hasta cumplir los atributos HTML equivalentes a `src/domain/shared/validators.ts` en login, registro, recuperar, restablecer, cambiar contraseña, vehículos y datos personales de Mi cuenta.
- **Navegación del pasajero y Mi cuenta:** en `/pasajero` el avatar y `"Hola, {nombre}"` forman un solo enlace `"Ir a Mi cuenta"`, se retira el pie `"Acciones de cuenta"` y se agrega la sección `"Seguridad"` con `"Cambiar contraseña"` en `/pasajero/cuenta`. La campana de notificaciones (`NotificationBell`, polling cada 30 s e insignia `"+9"`) sube al extremo superior derecho de los encabezados principales (`PassengerPageHeader`) y la barra inferior queda con 5 ítems (`Inicio · Vehículos · QR · Saldo · Cuenta`) con **QR circular elevado al centro** (`featured: true` en `BottomNav`).
- **Mapa ampliable:** el mapa incrustado en `/pasajero` incluye el botón `"Ampliar mapa"` (`Maximize2`, 44 px) que abre un `<dialog>` modal nativo centrado (`92vw × 80dvh`, máx. 960 px) con fondo desenfocado, mapa en vivo a tamaño completo (`map.resize()`), rotación de ≈ 37°, popups y cierre por botón, Esc o clic en el fondo devolviendo el foco al disparador.
- **Catálogo de vehículos e ilustraciones por carrocería:** dominio puro `src/domain/vehicles/vehicle-catalog.ts` con marcas y modelos comunes en México (2015–2026) para automóviles, camionetas y motocicletas (bicicletas genéricas), 10 siluetas SVG planas en `VehicleIcon` sin logotipos ni fotos de fabricantes, combobox accesible con búsqueda y opción libre (`CatalogCombobox`) en el formulario de vehículos y uso de `bodyStyleFor` en galería, `/pasajero/qr` y `"¡Listo, abordaste!"`.

### 2026-12-05 — Superadministración con gestión y análisis (bloque 1)
- **Decisión del PO — Separación de operación vs. gestión y análisis:** el Administrador del muelle se concentra en la operación diaria (taquilla, operación, recargas y corte de caja), mientras el Superadministrador asume los módulos de gestión y análisis. El único módulo compartido entre ambos roles es **Mapa en vivo**. En este bloque 1 se trasladan **Flota**, **Choferes** y **Reportes**; Tarifas, Descuentos y Horario/Avisos se moverán en el bloque 2.
- **Tema morado por variables CSS (`.theme-super`):** en `src/app/globals.css`, `.theme-super` reasigna `--brand` (`#3b2a5c`), `--brand-hover` (`#2d1f48`), `--brand-accent` (`#5b4590`, contraste 7.78:1 sobre blanco y 7.16:1 sobre `--surface`) y `--primary`, y se aplica en el contenedor raíz de `src/app/superadmin/layout.tsx`. Las gráficas SVG de `reports-view.tsx` migraron de colores hex fijos a `var(--brand)`, `var(--brand-accent)`, `var(--sea)` y `var(--sun)`, permitiendo reutilizar el diseño del admin en tono morado sin duplicar pantallas.
- **Barra lateral agrupada compartida (`SideNav`):** se extrajo `src/components/navigation/side-nav.tsx` (`tone: "brand" | "super"`, grupos e insignia numérica opcional) usado tanto por `AdminNav` como por `SuperadminNav`. El marco de `/superadmin` adopta barra superior delgada morada (título, computadora actual, nombre, enlace «Contraseña» y «Cerrar sesión») y barra lateral blanca con grupos **Inicio**, **Gestión** (Flota, Choferes), **Análisis** (Reportes, Mapa en vivo) y **Sistema** (Cuentas, Computadoras con insignia de pendientes, Bitácora).
- **Traslado y compatibilidad de enlaces:** Flota (`/superadmin/flota`), Choferes (`/superadmin/choferes`) y Reportes (`/superadmin/reportes`, `GET /api/superadmin/reportes/export.csv`) quedaron protegidos solo para `SUPERADMIN` (se verificó que ninguna acción de flota o choferes dependía de `getCurrentStaffPost`), y `next.config.ts` añade `redirects()` permanentes (308) desde `/admin/flota/:path*`, `/admin/choferes/:path*` y `/admin/reportes/:path*`.
- **Mapa en vivo compartido:** se extrajo `StaffLiveMapView` (`src/components/live-map/staff-live-map-view.tsx`), reutilizado en `/admin/mapa` (`requireRole("ADMIN")`) y en `/superadmin/mapa` (`requireRole("SUPERADMIN")`, con `loading.tsx`), ambos mostrando ocupación y alertas de `max_trip_minutes`.

### 2026-12-05 — Superadministración con gestión y análisis (bloque 2)
- **Tarifas y Avisos/horario en Superadministración:** se trasladaron **Tarifas** (`/superadmin/tarifas`) y **Avisos y horario** (`/superadmin/avisos`) a rol exclusivo `SUPERADMIN`, con redirecciones permanentes (308) en `next.config.ts` desde `/admin/tarifas/:path*` y `/admin/avisos/:path*`. En `/superadmin/avisos` se incorporó un selector de muelle (`?muelle=` validado con Zod contra los muelles en BD) para administrar horario semanal, suspensiones y servicio extraordinario, y el formulario de avisos permite elegir «General (todos los muelles)» o cualquier muelle. En el tablero `/admin`, la tarjeta de avisos activos quedó de solo lectura.
- **Reglas de servidor por rol y muelle:** los casos de uso `publishAnnouncement`, `closeAnnouncement`, `updateServiceHours`, `setServiceSuspension` y `setExtraService` recibieron `actorRole: "ADMIN" | "SUPERADMIN"` validado con Zod: `ADMIN` mantiene la restricción a su propio muelle y `SUPERADMIN` puede operar sobre cualquier muelle existente (verificado vía `listDocks` / `ScheduleRepository.dockExists`).
- **Descuentos compartido con búsqueda rápida para taquilla:** se extrajo `DiscountReviewView`, `DiscountReviewList` y `reviewDiscountAction` (`assertRole("ADMIN", "SUPERADMIN")`) en `src/components/discounts/`, reutilizados en `/admin/descuentos` y `/superadmin/descuentos` (sin redirección). Se agregó búsqueda en servidor por nombre o correo (`<form method="get">` con `?q=`, 2–80 caracteres validados con `shortTextSchema`, filtrado en `PrismaDiscountRepository.listAllForAdmin` con `contains` + `mode: "insensitive"` sobre `fullName` y `email`) combinada con los filtros de estado y tipo.
- **Navegación final y tablero:** el Administrador queda con **Inicio**, **Operación diaria** (Taquilla, Operación, Recargas, Corte de caja), **Gestión** (Descuentos) y **Análisis** (Mapa en vivo). El Superadministrador agrupa en **Gestión** a Flota, Choferes, Tarifas, Descuentos y Avisos y horario, y su tablero `/superadmin` muestra accesos directos con contador de descuentos pendientes.

### 2026-12-06 — PWA instalable y modo sin conexión (#76)
- **Origen:** PR #97 de Diego (Serwist con `@serwist/turbopack`, manifiesto, datos sin conexión por usuario en IndexedDB y página `/~offline`), integrado por Omar con `develop` después del rediseño.
- **Seguridad:** el service worker no guarda páginas, datos de React ni `/api`; en un celular compartido el siguiente usuario no ve el saldo del anterior. Los datos sin conexión se borran al cerrar sesión y al llegar a `/login`.
- **Sin conexión:** la app instalada abre en `/pasajero`; si no hay red muestra primero el QR (que se calcula en el celular), luego saldo, últimos movimientos y viajes, y vuelve sola a la página real al recuperar la conexión.
- **Corrección clave:** sin una regla `NetworkOnly` para las navegaciones del pasajero, Serwist nunca mostraba la página de respaldo.

### 2026-12-06 — Mercado Pago de prueba con las credenciales nuevas
- Mercado Pago ahora entrega las credenciales de prueba con prefijo `APP_USR-` (igual que producción). `MP_MODE="sandbox"` las acepta junto con las antiguas `TEST-`; la seguridad depende de copiar el token de «Credenciales de prueba». Con `APP_USR-` de prueba se usa el `init_point` y no se prellena el correo del pasajero para no mezclar cuentas reales y de prueba.

### 2026-12-06 — Validaciones, fotos, mapa ampliado, transbordador y viaje terminado (ronda 1)
- **Validaciones unificadas (`src/domain/shared/input-limits.ts` + `PhoneInput`):** se exportaron constantes de atributos HTML derivadas directamente de `validators.ts` (placas 3–10 caracteres, celular mexicano de 10 dígitos con `PhoneInput` que filtra a dígitos al escribir y normaliza pegados como `229 123 4567` o `+52`, nombres 2–80, capacidades 1–500 / 0–200, motivos 300/500, montos y fechas) y se aplicaron en todos los formularios de todos los perfiles y en los esquemas de servidor.
- **Fotos por archivo privado en flota y choferes:** se reemplazaron los campos de URL en `/superadmin/flota` y `/superadmin/choferes/[id]` por subida de archivos validados por magic bytes (JPEG/PNG/WebP, máx. 5 MB) sobre `FileStorage` (carpetas `vessels/` y `profiles/`), con rutas `GET`/`POST`/`DELETE` en `/api/superadmin/flota/[id]/foto` y `/api/superadmin/choferes/[id]/foto`, borrado del archivo anterior, compatibilidad con URLs antiguas (`resolveDisplayPhotoSrc`) y bitácora transaccional (`VESSEL_PHOTO_*`, `DRIVER_PHOTO_*`).
- **Gestión de solicitud pendiente en descuentos (`/pasajero/descuento`):** mientras la solicitud esté `PENDING`, el pasajero puede **Cambiar foto** (reemplaza la credencial y borra la anterior) o **Retirar solicitud** (con `ConfirmDialog`, borra archivo y registro), con protección de concurrencia (`updateMany`/`deleteMany` filtrando `status: "PENDING"`) y bitácora transaccional (`DISCOUNT_CREDENTIAL_UPDATED`, `DISCOUNT_REQUEST_WITHDRAWN`).
- **Mapa ampliado estable (`live-map.tsx`):** se eliminó `initial.docks` de las dependencias del efecto que crea MapLibre (usando `initialDocksRef`) y el modal recibe `externalData`/`externalOffline` del mapa padre para conservar zoom, posición y selección sin recrearse ni duplicar consultas cada 7 s.
- **Capacidades predeterminadas de transbordador:** nueva constante de dominio `src/domain/fleet/default-capacities.ts` (40 pasajeros; Automóvil 15, Camioneta 15, Motocicleta 10, Bicicleta 10) usada al dar de alta embarcaciones en `vessel-form.tsx` y en `prisma/seed.ts`.
- **Pantalla «¡Llegaste a {destino}!» para el pasajero:** `GET /api/pasajero/abordaje` devuelve ahora también viajes `FINISHED` (durante 30 min tras `arrivedAt`, con duración, origen → destino, embarcación, lugar, monto y vehículo) y `CANCELLED`. Tanto `/pasajero/qr` como `/pasajero` muestran `"En camino a {destino}"` durante el cruce y `"¡Llegaste a {destino}!"` al terminar, deteniendo el polling de 5 s al finalizar y permitiendo cerrar con `"Listo"` (persistido por usuario en `localStorage` y limpiado al cerrar sesión).

### 2026-12-06 — Filas separadas por tipo y confirmaciones del admin en el flujo del chofer (ronda 2)
- **ADR 0003 (`docs/adr/0003-filas-por-tipo-y-confirmaciones.md`) y migración `20261206120000_filas_por_tipo_y_confirmaciones`:** se añadieron `departures.vessel_kind`, `arrival_confirmed_at/by` y `start_requested_at/by`, se reemplazó `departures_one_boarding_per_dock` por `departures_one_boarding_per_dock_kind` y se agregó la restricción `CHECK` `departures_confirmed_before_boarding` para impedir en BD que una unidad aborde o zarpe sin llegada confirmada.
- **Filas independientes Lancha / Transbordador:** cada muelle puede tener abordando simultáneamente una lancha y un transbordador. `pickNextInQueue`, `enqueueDeparture`, `startNextBoarding`, `closeBoarding`, `cancelDeparture`, `reorderQueue` y la promoción automática al llenarse en `occupySeat` filtran por muelle y tipo, considerando únicamente salidas con llegada confirmada.
- **Flujo del chofer con confirmación obligatoria y horario de servicio:** el chofer declara en qué muelle está (`declareDriverDock`, permitido siempre; si estaba en fila en el otro muelle aplica «vuelta vacía» cancelando su lugar anterior). Al terminar un viaje, `createReturnDeparture` crea la salida de regreso como `QUEUED` sin confirmar. El admin confirma (`confirmArrival`) o rechaza (`rejectArrival`) la llegada. Para zarpar, el chofer solicita salida (`requestTripStart` / `cancelTripStartRequest`) y el admin del muelle de origen confirma (`startTrip`) o rechaza con motivo (`rejectTripStart`, visible al chofer). Confirmar llegada, abrir abordaje, solicitar salida y confirmar salida se rechazan con `SERVICE_CLOSED` si el muelle está cerrado según `evaluateServiceOpen`.
- **Taquilla y Operación del admin:** `/admin/taquilla` incorpora el selector segmentado **Lancha | Transbordador** (`?tipo=lancha|transbordador`) y rechaza sin cobrar (`VEHICLE_NOT_ALLOWED_ON_BOAT`) cualquier QR con vehículo escaneado en modo Lancha. `/admin/operacion` muestra la sección destacada **«Por confirmar»** (con auto-actualización cada 7 s y `ConfirmDialog` en rechazos), dos paneles separados (Lanchas y Transbordador) y retira el inicio unilateral de viajes del admin; `/admin` muestra el aviso con el conteo de pendientes por confirmar.

### 2026-12-07 — Área del administrador: General, Lanchas o Transbordador (ADR 0004)
- **Motivo:** cada muelle tendrá dos computadoras (una para el transbordador y otra para las lanchas). En vez de crear roles nuevos, el rol `ADMIN` recibe un **área** opcional, igual que ya tenía un muelle.
- **Base de datos:** migración `20261207120000_area_del_administrador` con `vessel_scope` nullable en `users` y `authorized_devices`; `NULL` = General, así que las cuentas y computadoras existentes siguen igual.
- **Reglas y sesión:** `src/domain/auth/staff-area.ts` (`areasCompatible`, `effectiveArea`, `assertCanOperateKind`, `areaLabel`); `checkDevice` rechaza con `WRONG_AREA` y `getCurrentStaffPost` devuelve el área efectiva, única fuente del área en pantallas y acciones.
- **Pantallas del admin:** taquilla con el tipo fijo («Taquilla de lanchas» / «Taquilla del transbordador»), operación con un solo panel y «Por confirmar» filtrado, tablero `/admin` filtrado e insignia de área en la barra superior. Cada acción de taquilla y operación verifica el tipo de la salida o embarcación en servidor (`OUT_OF_AREA`).
- **Superadministrador:** selector de área al crear y editar administradores y al aprobar y editar computadoras, con bitácora en la misma transacción y cierre de sesiones.
- **Pruebas:** unitarias de dominio, login, personal y computadoras; E2E `tests/e2e/area-admin.spec.ts`.

### 2026-12-07 — Espacios de vehículos, códigos de flota, embarcación en uso, descuentos, recarga mínima y botón «atrás» (ADR 0005)
- **Espacios compartidos en el transbordador:** autos y camionetas comparten 15 lugares y motos y bicicletas 10 (`vehicle_types.space`, tablas por espacio y migración `20261207130000_espacios_vehiculos_y_embarcacion_en_uso`, que conserva la ocupación de las salidas existentes). Formulario de flota con dos campos («Autos y camionetas», «Motos y bicicletas»).
- **Códigos de flota:** patrón fijo `L-NN` (lanchas) y `T-NN` (transbordadores); el superadmin elige de una lista de códigos libres que se rellena en orden.
- **Embarcación en uso del chofer:** el superadmin puede dar acceso a la misma embarcación a varios choferes, pero cada chofer usa una sola y cada embarcación la usa un solo chofer (índices únicos sobre `vessel_drivers.active_since`). Cambiar de embarcación estando en fila cancela su lugar; en abordaje o tránsito no se puede. Las operaciones del chofer exigen la embarcación en uso.
- **Descuentos:** visor ampliado con zoom de la credencial para admin y superadmin.
- **Recarga mínima de $1** en efectivo y en línea (`topup_min`).
- **Botón «atrás»:** en el inicio de cada rol pregunta «¿Quieres cerrar sesión?»; el login reemplaza el historial.

### 2026-12-08 — Formularios, fotos y mapa ampliado (parte 1 de la ronda de ajustes)
- **Fotos desde la cámara:** fallaban en producción porque pesaban más que el límite de 1 MB de las Server Actions (y que los 4.5 MB de Vercel). Ahora el navegador las reduce a 1600 px en JPEG antes de enviarlas; si una foto no se puede reducir y pasa de 5 MB, el formulario dice cuánto pesa. El servidor sigue validando magic bytes y 5 MB.
- **Colores por lista:** vehículos del pasajero y embarcaciones eligen el color de una lista desplegable; el servidor solo acepta esos nombres. Los colores capturados antes se preseleccionan con su equivalente de la lista.
- **Placas:** se corrigió la letra que se perdía al teclear; el botón deshabilitado ahora dice exactamente qué falta o qué carácter no se permite.
- **Seguridad de formularios:** revisadas las 23 Server Actions y rutas API: todas validan con Zod en el caso de uso, no hay SQL crudo inseguro y las redirecciones del login solo aceptan rutas internas. Se agregó lista blanca de caracteres a marca y modelo, y validación de texto seguro a la etiqueta de la lista de espera.
- **Mapa ampliado** también para administrador y superadministrador.

### 2026-12-08 — Servicio entre muelles, salida cancelada y fila del pasajero (parte 2, ADR 0006)
- **Suspensión y servicio extraordinario de común acuerdo:** el administrador de un muelle ya no puede dejar un muelle abierto y el otro cerrado. Envía una solicitud al otro muelle; si el otro administrador la acepta, el cambio se aplica a los dos muelles; si la rechaza (con motivo), no cambia nada. Solo puede haber una solicitud pendiente por muelle.
- **Superadministrador:** suspende, reanuda o abre servicio extraordinario para todo el cruce de una vez; las solicitudes pendientes del mismo tipo quedan resueltas.
- **Salida cancelada:** la embarcación queda sin ninguna salida activa en ningún muelle; el chofer ve el aviso y vuelve a declarar en qué muelle está (decisión del PO: el chofer puede haber quedado en el otro muelle).
- **Fila para el pasajero:** «Muelles ahora» muestra, por muelle y tipo, las embarcaciones en fila con su hora estimada de salida (según el ritmo de la que aborda o `max_boarding_minutes`), o «Servicio cerrado/suspendido».

### 2026-12-08 — QR con varios boletos (parte 3, ADR 0007)
- **Hasta 5 boletos con un QR:** al escanear, el admin ve una vista previa (sin cobrar) con el nombre, el saldo y un contador de boletos; confirma con «Cobrar N boletos». Todo se cobra del saldo del titular en una sola venta.
- **Descuento solo para el titular:** los acompañantes pagan tarifa general (Lancha) o de peatón (Transbordador). Si el titular trae su credencial física y no la tiene validada en la app, el admin marca «Mostró credencial en taquilla» y elige Estudiante o INAPAM (solo Lancha, un descuento por viaje en curso).
- **Boletos de acompañantes:** sin cuenta, con código de boleto propio e impresión; si se cancela uno, el reembolso va al saldo del titular.
- **El pasajero** ve cuántos boletos pagó y sus lugares en «¡Listo, abordaste!».
- **Cambio en la operación:** cada escaneo necesita confirmar (Enter) antes de cobrar; si pasa más de un minuto, el QR vence y se vuelve a escanear.

### 2026-12-08 — Notificaciones al celular y avisos de operación al admin (parte 4, ADR 0008)
- **Pasajero:** avisos, suspensión, reanudación, servicio extraordinario, cambios de tarifa y de horario llegan a la bandeja y como notificación al celular (Web Push). Se activan con «Activar notificaciones en este celular»; en iPhone primero hay que instalar la app en la pantalla de inicio. Al cerrar sesión se desactivan en ese celular.
- **Llaves VAPID:** se generan una sola vez con `npx web-push generate-vapid-keys` y viven en Vercel (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`). Cambiarlas obliga a todos a volver a activar las notificaciones.
- **Administrador:** número amarillo junto a «Operación», campana arriba a la derecha y cuadro «Notificaciones» en taquilla con las llegadas, solicitudes de salida y solicitudes del otro muelle por confirmar; se actualiza cada 7 s.
- **Completado después:** la recarga en línea, los reembolsos por salida o boleto cancelado, los incidentes y el fin del servicio extraordinario también llegan al celular. El fin automático del servicio extraordinario (al llegar su hora) no notifica: no hay tarea programada; el aviso de activación ya dice hasta qué hora.


### 2026-12-10 — Transbordador con otro vehículo (ADR 0016)

- El PO pidió que en el transbordador el pasajero pueda volver a pasar su QR con otro de sus vehículos, como en lancha
  (hasta 5 boletos). Se confirmó que quien aborda con vehículo ocupa un lugar y un espacio y paga solo la tarifa del
  vehículo; cada vehículo extra cuenta igual (su conductor). Un mismo vehículo no puede ir dos veces en la misma salida.
- También se aseguró con una prueba que el pasajero puede abordar otro transbordador mientras el primero va en camino.

### 2026-12-10 — Cancelar en transbordador (ADR 0015)

- El PO decidió que en el transbordador el pasajero puede cancelar desde la app como en lancha, pero solo mientras
  aborda y sin reembolso; la taquilla sigue la misma regla. Al revisar se encontró que la cancelación desde la app no
  liberaba el espacio del vehículo; se corrigió.

### 2026-12-10 — Ingreso por día con detalle

- El PO pidió un historial claro de cada compra (persona, monto cobrado, devuelto, cómo) y que las listas muestren lo
  más nuevo arriba. Se resolvió con un detalle por día dentro de Reportes (también para el admin, limitado a su muelle)
  sin migraciones: los datos ya existían desde el registro de devoluciones.
- Siguen dos bloques del transbordador: cancelar desde la app (solo abordando, sin reembolso, también en taquilla) y
  volver a pasar el QR con otro vehículo en la misma salida (hasta 5 boletos).

### 2026-12-10 — Registro de devoluciones (ADR 0014)

- El PO preguntó si un cambio de tarifa ($10 → $12) altera reportes e historial: no, cada boleto guarda lo cobrado y
  las tarifas se versionan. Sí había incongruencias en devoluciones (cancelaciones sin reembolso contadas como
  devolución, devoluciones fechadas por la venta y restadas del turno que vendió).
- Decisión del PO: registro de devolución en cada boleto cancelado; el efectivo sale de la caja de quien cancela; y
  la cancelación en taquilla sigue las mismas reglas que la app del pasajero (sin devolución con el abordaje cerrado).

### 2026-12-10 — Venta en efectivo con confirmación

- El PO pidió que el admin vea el desglose de la compra en efectivo (cuántos boletos de cada categoría y el total)
  antes de cobrar, para corregir errores como un descuento puesto de más. Nada se cobra hasta «Confirmar compra».
- En la revisión del dinero se confirmó que cambiar una tarifa no altera el historial: cada boleto guarda lo que se
  cobró y las tarifas se cierran con fecha. Se detectaron dos fallas en devoluciones (cancelaciones sin reembolso
  contadas como devolución y devoluciones fechadas por la venta), que se atienden en la siguiente parte.

### 2026-12-10 — Lugares libres y QR otra vez en la misma salida

- El PO notó que, tras cancelar, el siguiente pasajero podía ver «lugar 41» en una lancha de 40. Ahora cada boleto
  recibe el número libre más bajo; el cancelado conserva el suyo en el historial (ADR 0013).
- En lancha, el pasajero puede volver a pasar su QR en la misma salida para comprar más boletos, hasta 5 activos
  (también tras cancelar algunos).

### 2026-12-10 — Salir de la fila con permiso y QR en Recargas

- Decisión del PO: si el admin ya confirmó la llegada de un chofer, este ya no puede retirarse de la fila por su cuenta.
  Pide «Salir de la fila» y el admin lo confirma o lo rechaza; al confirmarse, se reembolsan los lugares apartados y el
  chofer vuelve a elegir muelle o deja la embarcación (ADR 0012).
- Recargas ahora tiene «Escanear QR» con la cámara, con el mismo lector de la taquilla.

### 2026-12-09 — QR completo (issue #39)

- El PO pidió que lo nuevo sume sin quitar nada del QR actual. La taquilla ahora dice por qué no pasa un QR (vencido,
  alterado, no es de Paso de Lanchas, sesión cerrada o ya usado), siempre después de «QR no válido.».
- El pasajero puede «Cerrar sesión en todos mis dispositivos» si pierde el celular: se cierran sus sesiones, se revoca
  su QR y se apagan sus notificaciones push.

### 2026-12-09 — Ronda de abordaje, parte 4: boletos apartados en la siguiente lancha (solo lancha)

- Si el pasajero pide con su QR más boletos que lugares libres, el excedente se cobra y se aparta en la siguiente lancha
  en fila con llegada confirmada; nunca en una que aún viene cruzando (decisión del PO). Si no hay o no caben, no se
  ofrece.
- Si esa lancha se cancela, se reembolsa al titular. El chofer no puede soltarla ni cambiar de muelle mientras tenga
  lugares apartados; el administrador debe cancelar la salida.
- El pasajero ve «Lugar apartado en …» y puede cancelarlo con reembolso (ADR 0011). Con esto termina la ronda de
  abordaje (partes 1 a 4).

### 2026-12-09 — Ronda de abordaje, parte 3: el pasajero cancela, asiento libre y varios viajes (solo lancha)

- El pasajero cancela desde la app cuántos boletos quiera de su compra con QR; se cancelan primero los más baratos (los
  de descuento). Mientras la lancha aborda se reembolsa a su saldo; con el abordaje cerrado se permite, sin reembolso.
- Con lugares libres y el abordaje cerrado, el chofer presiona «Avisar asiento libre»; el administrador lo confirma
  (reabre el abordaje con las reglas del ADR 0009) o lo rechaza con motivo, que el chofer ve.
- El pasajero puede tener varios viajes en curso (p. ej. un amigo con su cuenta en otra lancha): los ve en «Tus viajes en
  curso» y puede volver a mostrar su QR después de abordar. El descuento sigue sin aplicar a dos viajes a la vez.
- Migración `20261209130000_asiento_libre_del_chofer` (ADR 0010). Sigue la Parte 4 (boletos que no caben apartados en la
  siguiente lancha).

### 2026-12-09 — Ronda de abordaje, parte 2: reabrir abordaje

- El admin del muelle puede **reabrir el abordaje** de una salida cerrada (Lancha o Transbordador) si el viaje no ha
  iniciado, quedan lugares y el muelle está en servicio (ADR 0009).
- Si la siguiente embarcación ya pasó a abordar **sin pasajeros**, regresa al primer lugar de la fila y la reabierta
  vuelve a abordar; si **ya tiene pasajeros**, no se permite y se explica por qué (decisión del PO).
- Al reabrir se borra la solicitud de salida del chofer: debe volver a pedirla.
- «Viajes del muelle» muestra «Reabrir abordaje» (azul, directo) y «Cancelar» (abre el detalle con el motivo listo).
- Siguen la Parte 3 (cancelación por el pasajero, asiento libre del chofer y dos viajes activos) y la Parte 4 (boletos
  que no caben, apartados en la siguiente lancha).

### 2026-12-09 — Ronda de abordaje, parte 1: transbordador en el QR, bicicleta sin placas y tablas del superadmin
- **QR:** el selector ahora es «Lancha | Transbordador». En transbordador se elige un vehículo o «Voy a pie (sin vehículo)» (se cobra la tarifa de peatón); tocar el vehículo elegido lo quita. Las preferencias viejas del celular se leen sin perderse.
- **Confirmación tras abordar:** si el pasajero tenía un viaje terminado hace menos de 30 min, la pantalla del QR y el inicio dejaban de consultar y no detectaban el siguiente abordaje (por eso fallaba en el transbordador después de una lancha). Ahora siempre consultan mientras la pantalla está visible (`passengerBoardingPollMs`).
- **Bicicleta sin placas:** `vehicle_types.requires_plate` y `vehicles.plate` opcional (migración `20261209120000_bicicleta_sin_placas`); el campo «Placas» se oculta para bicicletas y el servidor guarda `NULL`. Donde se muestran placas aparece «Sin placas».
- **Tablas del superadmin:** `ScrollTable` con alto máximo y encabezado fijo, para que la barra horizontal quede siempre a la vista (cuentas, computadoras, bitácora, flota, choferes, tarifas y reportes).
- **Siguientes partes decididas con el PO:** reabrir abordaje (si la siguiente embarcación ya está abordando sin pasajeros vuelve a la fila; con pasajeros no se reabre), cancelación del pasajero y «asiento libre» confirmado por el admin, dos viajes activos y boletos que no caben apartados en la siguiente lancha en fila con llegada confirmada.
