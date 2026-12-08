# ADR 0008: Notificaciones Web Push al pasajero y avisos de operación al administrador

- **Fecha:** 2026-12-08
- **Estado:** Aceptada
- **Autores:** Omar (Product Owner + Arquitectura), con Claude y Antigravity

## Contexto

Los pasajeros necesitaban enterarse de avisos del servicio, suspensiones, reanudaciones, servicio extraordinario, cambios de tarifa y cambios de horario sin tener que abrir manualmente la pantalla de inicio ni revisar la bandeja en `/pasajero/notificaciones`.

Por otro lado, los administradores de muelle tenían que cambiar continuamente a `/admin/operacion` para comprobar si un chofer había declarado su llegada, solicitado salida o si el otro muelle había enviado una solicitud de suspensión o servicio extraordinario. El Product Owner pidió un aviso visible en todo el panel de administración (campana arriba a la derecha + insignia amarilla junto a «Operación») y un cuadro fijo «Notificaciones» en `/admin/taquilla` entre «Fila de lanchas» y «Acciones de taquilla».

## Decisión

1. **Web Push con VAPID opcional (`src/lib/env.ts`, `src/infrastructure/notifications/web-push-sender.ts`):**
   - Se agregan las variables opcionales `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` y `VAPID_SUBJECT` (`mailto:` o `https://`). Si faltan, la aplicación sigue funcionando normalmente (bandeja interna intacta) y el adaptador `WebPushSender` omite el envío push registrando un único `console.info` sin secretos.
   - La llave pública **no** usa `NEXT_PUBLIC_*`: se entrega al navegador del pasajero mediante `GET /api/push/llave-publica` (protegida con `requireApiRole("PASSENGER")`, `Cache-Control: no-store`). Esto permite rotar llaves en Vercel sin recompilar el paquete del cliente.
   - Las suscripciones del dispositivo se registran en `push_subscriptions` vía `POST /api/pasajero/push` (validación Zod de URL HTTPS ≤ 1000 caracteres y llaves `p256dh`/`auth` en base64url; upsert por `endpoint` con reasignación si cambia de usuario; límite de 5 suscripciones por usuario borrando las más antiguas) y se eliminan con `DELETE /api/pasajero/push`. Al cerrar sesión (`performClientLogout`), el navegador cancela su suscripción y llama `DELETE` sin bloquear la salida.

2. **Envío asíncrono con `after()` y limpieza de suscripciones vencidas:**
   - El caso de uso reutilizable `createNotifyPassengers` (`src/application/notifications/notify-passengers.ts`) persiste los registros en `notifications` para pasajeros `ACTIVE`, no borrados y con `notifications_enabled = true`, y programa el envío Web Push mediante `after()` de `next/server` (nunca dentro de una transacción de base de datos ni bloqueando la respuesta de la Server Action).
   - `WebPushSender` envía en lotes de concurrencia limitada (20), `TTL` de 12 horas y `urgency: "high"` en suspensiones de servicio. Cuando el servicio push responde `404` o `410`, las suscripciones expiradas se eliminan automáticamente de `push_subscriptions`. Cualquier otro error se registra sin datos personales y nunca hace fallar la operación principal.
   - El service worker (`src/app/sw.ts`) atiende `push` (mostrando la notificación con `/icons/icon-192.png`) y `notificationclick` (enfocando una pestaña del mismo origen o abriendo solo rutas internas que inicien con `/`), sin alterar las reglas de caché de Serwist.

3. **Limitaciones conocidas de iPhone/iPad:**
   - En iOS/iPadOS (16.4+), Web Push solo funciona cuando la PWA está instalada en la pantalla de inicio (`display-mode: standalone` o `navigator.standalone === true`). `PushToggle` detecta iOS fuera de modo instalado y muestra la guía «En iPhone, primero instala la app: Compartir → Agregar a pantalla de inicio».

4. **Avisos de operación al administrador con polling compartido cada 7 s:**
   - Se extrae la consulta de pendientes a `createListAdminNotifications` (`src/application/admin-notifications/`) y `PrismaAdminNotificationsReader`, respetando el muelle y el área efectiva (`getCurrentStaffPost`) del administrador: llegadas por confirmar y solicitudes de salida se filtran por área, mientras las solicitudes de servicio entre muelles aplican a todo el muelle (ADR 0006). Se ordenan de la más antigua a la más reciente y no incluyen datos personales de pasajeros.
   - `GET /api/admin/notificaciones` (`requireApiRole("ADMIN")`, `Cache-Control: no-store`) alimenta un contexto único `AdminNotificationsProvider` en `src/app/admin/layout.tsx` que consulta cada 7 s, pausa cuando la pestaña está oculta (`visibilitychange`) y reanuda al volver.
   - La misma fuente alimenta la insignia amarilla de «Operación» en `AdminNav`, la campana con popover accesible en la barra superior (oculta en `/admin/taquilla`) y el cuadro fijo «Notificaciones» en `/admin/taquilla`. Al subir el total respecto a la consulta anterior, se anuncia por `aria-live="polite"` y se resalta brevemente el control respetando `prefers-reduced-motion`, sin sonido.

## Consecuencias

- **Positivas:**
  - Los pasajeros reciben avisos críticos (suspensiones, reanudaciones, servicio extraordinario, tarifas, horarios, avisos y recargas en taquilla) en su celular incluso con la app cerrada, manteniendo un respaldo completo en `/pasajero/notificaciones`.
  - Los administradores ven en tiempo real (≤ 7 s) las solicitudes pendientes desde cualquier pantalla sin cambiar constantemente a `/admin/operacion`, y con una sola petición periódica compartida por pestaña.
  - La rotación de llaves VAPID en Vercel no exige recompilar el frontend y las suscripciones caducadas se depuran solas.
- **Compensaciones:**
  - El service worker solo se registra en producción (`npm run build && npm run start`), por lo que las pruebas locales de Web Push requieren compilación local en Chrome.
  - En iOS el pasajero debe instalar primero la PWA en su pantalla de inicio para recibir notificaciones push.
