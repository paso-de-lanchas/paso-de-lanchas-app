# Validaciones de entrada (Zod + HTML)

> Fuente de verdad única: el servidor siempre valida toda entrada con **Zod 4** usando los
> validadores compartidos de lista blanca en `src/domain/shared/validators.ts` (pruebas en
> `src/domain/shared/validators.test.ts`). Los formularios replican `required`, `minLength`,
> `maxLength`, `inputMode` y `autoComplete` para orientar antes de enviar.

## Catálogo de validadores compartidos (`src/domain/shared/validators.ts`)

| Campo / tipo | Validador | Regla de lista blanca | Dónde se usa |
|---|---|---|---|
| **Nombre de persona** | `personNameSchema` | Letras Unicode (incluye acentos y ñ/Ñ), espacios, apóstrofo (`'`) y guion (`-`); 2–80 caracteres; sin caracteres de control ni etiquetas HTML | Registro (`register-passenger.ts`, `register-form.tsx`), Perfil (`profile-input.ts`, `profile-form.tsx`) |
| **Correo electrónico** | `emailValidator` / `sharedEmailSchema` | Trim, minúsculas, Zod `z.email()`, ≤ 254 caracteres (120 en columnas `VARCHAR(120)`) | Login (`login.ts`), Registro (`register-passenger.ts`), Recuperar contraseña (`password-schema.ts`), Alta de personal (`staff-input.ts`) |
| **Celular mexicano** | `mexicanPhoneSchema` / `optionalMexicanPhoneSchema` | 10 dígitos exactos tras normalizar espacios, guiones, paréntesis y prefijo `+52` | Registro (`register-passenger.ts`), Perfil (`profile-input.ts`), Alta de personal (`staff-input.ts`) |
| **Placas de vehículo** | `plateValidator` (+ `normalizePlate`) | Mayúsculas, A–Z, 0–9 y guion (3–10 por defecto; 4–15 alfanuméricos normalizados en `vehicles`) | Galería de vehículos (`vehicle-input.ts`, `vehicle-form.tsx`) |
| **Montos en pesos** | `pesoAmountSchema` | Entero o hasta 2 decimales (`/^\d+(?:\.\d{1,2})?$/`), finito, dentro de rango `[min, max]` | Recarga en efectivo/en línea (`wallet`, `payments`), Corte de caja (`admin/caja/actions.ts`), Tarifas (`set-fare.ts`) |
| **Texto libre corto** | `shortTextSchema` | Una línea, trim, longitud `[min, max]`, sin caracteres de control (`0x00–0x1F`, `0x7F`) ni etiquetas HTML (`<tag>`) | Nombres de computadora (`device-use-cases.ts`), Títulos de avisos (`announcement-input.ts`), Motivos de cancelación/rechazo (`cancel-boarding.ts`, `discount-input.ts`), Personal (`staff-input.ts`), Búsqueda de pasajero en descuentos (`discountSearchSchema`, 2–80 caracteres en `list-admin-discounts.ts` y `?q=`) |
| **Texto libre largo** | `longTextSchema` | Permite saltos de línea, trim, longitud `[min, max]`, sin caracteres de control peligrosos ni etiquetas HTML | Mensajes de avisos (`announcement-input.ts`), Notas de corte de caja (`admin/caja/actions.ts`) |
| **Fechas calendario** | `isoDateSchema` | Formato `YYYY-MM-DD` y fecha calendario real (rechaza p. ej. `2026-02-30`) | Filtros de reportes y bitácora, vigencias de descuentos |
| **Identificadores UUID** | `uuidSchema` | Zod `z.uuid()` | Rutas API de archivos (`/api/admin/descuentos/[id]/credencial`, `/api/vehiculos/[id]/foto`), Notificaciones (`PATCH /api/pasajero/notificaciones`), Acciones del chofer (`startTripAction`, `finishTripAction`), Vehículos, Personal, Computadoras, Avisos, Cancelación de abordaje |
| **Enteros con rango** | `intRangeSchema` | Entero seguro dentro de `[min, max]` (acepta string o número) | Paginación `searchParams` (`/pasajero/saldo`, `/pasajero/viajes`), límites y capacidades |
| **Contraseñas** | `sharedPasswordSchema` (`passwordProblem`) | 8–128 caracteres, al menos una letra (`\p{L}`) y un número (`\p{N}`) | Registro, Cambiar contraseña, Restablecer contraseña (`password-schema.ts`) |
| **Imágenes subidas** | `validateImageBuffer` (`domain/files/image-validation.ts`) | Verificación por **magic bytes** (JPEG `FF D8 FF`, PNG `89 50 4E 47…`, WebP `RIFF…WEBP`), máximo **5 MB**, nunca confía en extensión ni `Content-Type` del navegador | Credencial de descuento (`/pasajero/descuento`), Foto de vehículo (`/pasajero/vehiculos`), Foto de perfil (`/pasajero/cuenta`) |
| **Webhook de pagos** | `webhookBodySchema` + firma HMAC (`mercado-pago-gateway.ts`) | JSON validado con Zod, `x-signature` validada con `MP_WEBHOOK_SECRET`, consulta directa al API de Mercado Pago y comparación exacta de monto/moneda | `POST /api/payments/webhook` |
| **Filtros de `searchParams`** | Zod `.safeParse` / `.catch` | Valores inválidos se ignoran con respaldo seguro o muestran aviso sin tronar la página | `/pasajero/saldo`, `/pasajero/viajes`, `/superadmin/reportes`, `/superadmin/personal`, `/superadmin/bitacora`, `/superadmin/avisos?muelle=`, `/admin/descuentos?q=`, `/superadmin/descuentos?q=`, `/login?verificacion=` |
