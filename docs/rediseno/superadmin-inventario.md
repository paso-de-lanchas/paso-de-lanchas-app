# Inventario de rediseño — Superadministración (`/superadmin`)

> Fecha: 2026-12-04  
> Referencias del prototipo (escritorio 1440 px): `SuperCuentas.dc.html`, `SuperComputadoras.dc.html`, `SuperBitacora.dc.html`  
> Código existente: `src/app/superadmin/**`, `src/application/staff/**`, `src/application/devices/**`, `src/application/audit/**`, `src/domain/auth/authorized-device.ts`, `src/domain/staff/staff-rules.ts`, `src/domain/audit/audit-log.ts`.

## Regla general
Todo lo que ya funciona en la aplicación (RBAC `SUPERADMIN`, reglas de #41, #42 y #69, bitácora transaccional e inmutable, rutas existentes y compatibilidad de pruebas) se conserva y se adapta a la identidad visual morada (`#3B2A5C`, token `--super`) del prototipo.

---

## 1. Marco e inicio (`/superadmin/layout.tsx`, `/superadmin/page.tsx`)

| Elemento | Estado | Acción |
|---|---|---|
| Barra superior morada `#3B2A5C` (`--super`), «Paso de Lanchas · Superadministración» | Solo prototipo | Agregar tokens `--super`, `--super-hover`, `--super-soft` en `globals.css` y construir barra fija en `src/app/superadmin/layout.tsx` |
| Nombre del superadmin, computadora actual y botón «Cerrar sesión» | En ambos | Mostrar en la barra superior con `LogoutButton variant="topbar"` y enlace «Cambiar contraseña» |
| Navegación `Inicio · Cuentas · Computadoras · Bitácora` con `aria-current` | En ambos | Conservar `nav[aria-label="Navegación principal"]` con enlaces `Inicio`, `Cuentas` (y compatibilidad en pruebas), `Computadoras`, `Bitácora` |
| Tablero accionable en `/superadmin` (solicitudes pendientes, cuentas bloqueadas, personal por rol/estado, accesos fallidos recientes, últimos eventos de bitácora, accesos a Administración permitidos por RBAC) | Solo prototipo / mejora | Reemplazar lista simple de enlaces por resumen accionable en tiempo real desde BD, con enlaces a `/admin/reportes`, `/admin/flota` y `/admin/choferes` (rutas que ya permiten `SUPERADMIN` sin cambiar permisos) |

---

## 2. Cuentas del personal (`/superadmin/personal`, `/nuevo`, `/[id]`)

| Elemento | Estado | Acción |
|---|---|---|
| Tabla de cuentas (persona con nombre y correo, rol con muelle, estado con insignia) | En ambos | Rediseñar tabla escritorio en `/superadmin/personal` con `tabular-nums`, insignias de color + texto (`Activa`, `Bloqueada`, `Desactivada`, `Pendiente de primer acceso`) |
| Columna «Último acceso» (de `sessions`/`audit_logs`; si hay bloqueo, «N intentos fallidos») | Solo prototipo | Ampliar `StaffAccount` y `prismaStaffRepository` para consultar último acceso (`LOGIN_SUCCEEDED` / `sessions.lastActivityAt`) |
| Acciones contextuales en tabla (`Desactivar` / `Desbloquear` / `Reactivar`, `Restablecer contraseña`) con confirmación y aviso `role="status"` | Solo prototipo (en app solo estaban en `/[id]`) | Agregar acciones contextuales con confirmación inline en la tabla y mantener `/superadmin/personal/[id]` completo |
| Filtros por rol, estado y búsqueda por nombre/correo | Parcial (faltaba búsqueda y estado «Pendiente de primer acceso») | Agregar campo de búsqueda `q` y filtro de estado efectivo (`ACTIVE`, `LOCKED`, `INACTIVE`, `PENDING_FIRST_ACCESS`) en `staff-input.ts` y `prisma-staff-repository.ts` |
| Panel lateral «Crear cuenta» en `/superadmin/personal` con selector visual Administrador/Chofer | Solo prototipo (en app solo estaba en `/nuevo`) | Integrar panel lateral en `/superadmin/personal` y reutilizar el mismo formulario rediseñado en `/superadmin/personal/nuevo` |
| **Invitación por correo con enlace de un solo uso** (sin contraseña por correo; 48 h alta, 30 min restablecer; respaldo de contraseña temporal si falla el correo) | Cambio de seguridad (decisión del equipo) | Actualizar `createStaffAccount`, `resetStaffPassword`, `prismaStaffRepository` y `emails.ts` reutilizando `auth_tokens` (`PASSWORD_RESET`) y `/recuperar/[token]`. Si SMTP falla, devolver `temporaryPassword` UNA vez como respaldo |
| Reglas de #41 (nunca superadmins ni pasajeros, desactivar cierra sesiones, bitácora en la misma transacción) | Solo app | Conservar intactas en dominio, casos de uso y repositorio |

---

## 3. Computadoras autorizadas (`/superadmin/computadoras`)

| Elemento | Estado | Acción |
|---|---|---|
| Texto explicativo superior | En ambos | Conservar y alinear con el prototipo |
| Sección destacada en ámbar «Solicitudes pendientes» (quién la pidió con rol, cuándo, navegador/sistema, Nombre, Muelle fijo para admin / Oficina para superadmin, Aprobar y Rechazar) | Parcial (faltaba navegador/sistema y vista unificada arriba) | Agregar columna nullable `authorized_devices.client_info VARCHAR(80)` (migración `20261204120000_info_navegador_computadora`), resumir `User-Agent` en dominio puro (`summarizeUserAgent`) al solicitar aprobación y mostrar solicitudes pendientes arriba en ámbar |
| Sección «Computadoras registradas» con tabla (nombre, muelle, aprobada fecha y por quién, último uso, estado Autorizada/Revocada, Revocar con confirmación y Renombrar) + filtros por muelle y estado | Parcial (antes eran pestañas sin filtro de muelle ni confirmación al revocar) | Mostrar ambas secciones en `/superadmin/computadoras` con filtros por muelle y estado (`?estado=` compatible), confirmación inline antes de revocar, renombrado inline y nota de cierre inmediato de sesiones |
| Reglas de #42 y compatibilidad con `computadoras.spec.ts` (`role="article"` con nombre de la computadora, botón `Aprobar`, `Revocar acceso`) | Solo app | Conservar `article` con `aria-label={device.name}`, etiquetas de campos y botones compatibles |

---

## 4. Bitácora de auditoría (`/superadmin/bitacora`)

| Elemento | Estado | Acción |
|---|---|---|
| Título «Bitácora de auditoría» y nota «Los registros no se pueden editar ni borrar.» | En ambos | Alinear copy y diseño con el prototipo |
| Chips por categoría (`Todo`, `Accesos`, `Dinero`, `Operación`, `Configuración`) | Solo prototipo | Crear mapeo puro `auditActionCategory` y `AUDIT_CATEGORIES` en `src/domain/audit/audit-log.ts` cubriendo todas las acciones registradas; soportar filtro `?categoria=` en `list-audit-logs.ts` y `prisma-audit-log-reader.ts` |
| Filtros de usuario, acción específica, rango de fechas en hora de México y validación resiliente con Zod (#69) | En ambos | Conservar `?usuario=`, `?accion=`, `?desde=`, `?hasta=`, `?pagina=` y el aviso `role="alert"` al ignorar filtros inválidos |
| Tabla con fecha/hora (`tabular-nums`), usuario, acción con nombre en español e insignia de color por categoría, detalle legible + JSON saneado expandible, equipo (`deviceName` / «Celular del chofer» / «Equipo nuevo») | Parcial | Agregar `summarizeAuditDetails` en dominio, `<details>` para JSON saneado completo y resolución de equipo usando `userRole` |
| Exportar CSV del filtro actual (`GET /api/superadmin/bitacora/export.csv`) | Nuevo (Tarea 4) | Crear ruta API protegida con `requireApiRole("SUPERADMIN")`, saneo de secretos y escape `csvCell` contra fórmulas |
| Inmutabilidad en BD (`audit_logs_immutable`) | Solo app | Conservar sin cambios |
