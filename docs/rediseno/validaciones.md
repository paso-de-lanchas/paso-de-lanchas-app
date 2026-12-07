# Validaciones de entrada (Zod + HTML)

> Fuente de verdad única: el servidor siempre valida toda entrada con **Zod 4** usando los
> validadores compartidos de lista blanca en `src/domain/shared/validators.ts` (pruebas en
> `src/domain/shared/validators.test.ts`). Las constantes de atributos HTML viven en
> `src/domain/shared/input-limits.ts` (pruebas en `src/domain/shared/input-limits.test.ts`) y
> garantizan que todos los formularios repliquen exactamente los límites del servidor.

## Catálogo de validadores compartidos (`src/domain/shared/validators.ts`)

| Campo / tipo | Validador | Regla de lista blanca | Constante HTML (`input-limits.ts`) |
|---|---|---|---|
| **Nombre de persona** | `personNameSchema` | Letras Unicode (acentos y ñ/Ñ), espacios, apóstrofo (`'`) y guion (`-`); 2–80 caracteres; sin control ni HTML | `PERSON_NAME_INPUT_PROPS` (`minLength=2`, `maxLength=80`, `autoComplete="name"`) |
| **Correo electrónico** | `emailValidator` / `sharedEmailSchema` | Trim, minúsculas, Zod `z.email()`, ≤ 254 caracteres | `EMAIL_INPUT_PROPS` (`type="email"`, `inputMode="email"`, `maxLength=254`) |
| **Celular mexicano** | `mexicanPhoneSchema` / `optionalMexicanPhoneSchema` | 10 dígitos exactos tras normalizar espacios, guiones, paréntesis y `+52` | `PHONE_INPUT_PROPS` + `PhoneInput` (`type="tel"`, `inputMode="numeric"`, `pattern="[0-9]{10}"`, `minLength=10`, `maxLength=10`, normaliza pegado) |
| **Placas de vehículo** | `plateValidator` (+ `normalizePlate`) | Mayúsculas, A–Z, 0–9 y guion; **3–10 caracteres** | `PLATE_INPUT_PROPS` (`minLength=3`, `maxLength=10`, `pattern="[A-Za-z0-9\\-]{3,10}"`, `autoCapitalize="characters"`) |
| **Montos en pesos** | `pesoAmountSchema` | Entero o hasta 2 decimales (`/^\d+(?:\.\d{1,2})?$/`), finito, dentro de `[min, max]` | `CASH_COUNTED_INPUT_PROPS` (`0..1000000`), `CASH_RECEIVED_INPUT_PROPS` (`0..100000`), `WALLET_ADJUSTMENT_INPUT_PROPS` (`0.01..100000`), `FARE_AMOUNT_INPUT_PROPS` (`0..100000`) |
| **Capacidades de flota** | `intRangeSchema` / `vesselFormSchema` | Enteros: pasajeros `1–500`, por vehículo `0–200` | `VESSEL_PASSENGER_CAPACITY_INPUT_PROPS`, `VESSEL_VEHICLE_CAPACITY_INPUT_PROPS` |
| **Texto libre corto** | `shortTextSchema` | Una línea, trim, longitud `[min, max]`, sin control ni HTML | `SHORT_REASON_INPUT_PROPS` (`1–300`), `DEVICE_NAME_INPUT_PROPS` (`2–60`), `ANNOUNCEMENT_TITLE_INPUT_PROPS` (`3–120`), `WAITLIST_LABEL_INPUT_PROPS` (`≤ 80`), `INCIDENT_TYPE_INPUT_PROPS` (`1–40`) |
| **Texto libre largo** | `longTextSchema` | Permite saltos de línea, trim, longitud `[min, max]`, sin control peligroso ni HTML | `LONG_REASON_INPUT_PROPS` (`1–500`), `ANNOUNCEMENT_MESSAGE_INPUT_PROPS` (`5–1000`), `INCIDENT_DESCRIPTION_INPUT_PROPS` (`1–500`) |
| **Fechas calendario** | `isoDateSchema` | Formato `YYYY-MM-DD` y fecha calendario real | `type="date"` / `type="datetime-local"` con `min="2026-01-01"` y `max="2099-12-31"` |
| **Identificadores UUID** | `uuidSchema` | Zod `z.uuid()` | Parámetros de ruta y campos ocultos validados en servidor |
| **Contraseñas** | `sharedPasswordSchema` (`passwordProblem`) | 8–128 caracteres, al menos una letra (`\p{L}`) y un número (`\p{N}`) | `PASSWORD_INPUT_PROPS` (`minLength=8`, `maxLength=128`) + `NEW_PASSWORD_PATTERN` |
| **Imágenes subidas** | `validateImageBuffer` (`domain/files/image-validation.ts`) | Magic bytes (JPEG, PNG, WebP), máx. **5 MB**, almacenamiento privado (`credentials/`, `vehicles/`, `profiles/`, `vessels/`) | `<input type="file" accept="image/jpeg,image/png,image/webp">` |

## Matriz campo → esquema → atributos HTML por pantalla

| Pantalla / formulario | Campo | Esquema de servidor | Atributos HTML / componente |
|---|---|---|---|
| `/login` (`login-form.tsx`) | Correo, contraseña | `emailValidator`, login schema | `EMAIL_INPUT_PROPS`, `maxLength=256` |
| `/registro` (`register-form.tsx`) | Nombre, correo, celular, contraseña | `personNameSchema`, `emailValidator`, `mexicanPhoneSchema`, `sharedPasswordSchema` | `PERSON_NAME_INPUT_PROPS`, `EMAIL_INPUT_PROPS`, `PhoneInput`, `PasswordField` (`8–128`) |
| `/recuperar` y `/recuperar/[token]` | Correo, contraseña nueva | `emailValidator`, `sharedPasswordSchema` | `EMAIL_INPUT_PROPS`, `PasswordField` (`8–128`) |
| `/pasajero/cuenta` (`profile-form.tsx`) | Nombre, celular, foto perfil | `personNameSchema`, `optionalMexicanPhoneSchema`, `validateImageBuffer` | `PERSON_NAME_INPUT_PROPS`, `PhoneInput`, `file` (JPEG/PNG/WebP) |
| `/pasajero/cuenta/cancelar` (`cancel-account-form.tsx`) | Contraseña actual, palabra `CANCELAR` | `cancelAccountSchema` | `PasswordField`, `CANCEL_ACCOUNT_WORD_INPUT_PROPS` (`maxLength=16`) |
| `/pasajero/vehiculos` (`vehicle-form.tsx`) | Marca, modelo, color, placas, foto | `vehicleSchema` (`PLATE_MIN_LENGTH=3..10`), `validateImageBuffer` | `VEHICLE_BRAND_INPUT_PROPS` (40), `VEHICLE_MODEL_INPUT_PROPS` (40), `VEHICLE_COLOR_INPUT_PROPS` (30), `PLATE_INPUT_PROPS` (`3–10`), `file` |
| `/pasajero/saldo/recargar` (`top-up-form.tsx`) | Monto a recargar | `pesoAmountSchema` con límites en BD | `type="number"`, `min`/`max` dinámicos de `system_settings`, `step="0.01"`, `inputMode="decimal"` |
| `/pasajero/descuento` (`discount-form.tsx`) | Tipo, credencial (alta y reemplazo) | `requestDiscountSchema`, `validateImageBuffer` | `radio`, `file` (`image/jpeg,image/png,image/webp`) |
| `/admin/taquilla` (`scan-panel.tsx`, `ticket-sale-panel.tsx`, `cancellable-boardings.tsx`) | Código QR, efectivo recibido, motivo cancelación | `verifyQr`, `sellTicketsSchema`, `shortTextSchema(500)` | `maxLength=200`, `CASH_RECEIVED_INPUT_PROPS`, `maxLength=500` |
| `/admin/operacion` (`operation-client.tsx`) | Lista espera, motivo servicio extra, tipo/descripción incidente | `shortTextSchema(80)`, `shortTextSchema(300)`, `shortTextSchema(40)`, `longTextSchema(500)` | `WAITLIST_LABEL_INPUT_PROPS`, `SHORT_REASON_INPUT_PROPS`, `INCIDENT_TYPE_INPUT_PROPS`, `INCIDENT_DESCRIPTION_INPUT_PROPS` |
| `/admin/operacion/[id]` (`detail-client.tsx`) | Motivo cancelación de salida | `shortTextSchema(300)` | `SHORT_REASON_INPUT_PROPS` |
| `/admin/recargas` (`wallet-manager.tsx`) | Contacto/QR, monto recarga, efectivo recibido, monto/motivo ajuste | `searchPassenger`, `topUpCash`, `adjustBalance` | `CONTACT_SEARCH_INPUT_PROPS` (254), `min`/`max` dinámicos, `CASH_RECEIVED_INPUT_PROPS`, `WALLET_ADJUSTMENT_INPUT_PROPS`, `SHORT_REASON_INPUT_PROPS` |
| `/admin/caja` (`close-shift-button.tsx`) | Efectivo contado, explicación diferencia | `pesoAmountSchema(0..1000000)`, `longTextSchema(500)` | `CASH_COUNTED_INPUT_PROPS`, `LONG_REASON_INPUT_PROPS` |
| `/admin/descuentos` y `/superadmin/descuentos` | Búsqueda `?q=`, fecha vigencia, motivo rechazo | `discountSearchSchema(2–80)`, `isoDateSchema`, `shortTextSchema(300)` | `minLength=2`, `maxLength=80`, `type="date"` (`2026..2099`), `SHORT_REASON_INPUT_PROPS` |
| `/superadmin/personal/nuevo` (`new-staff-form.tsx`) | Nombre, correo, celular, muelle | `personNameSchema`, `emailValidator`, `mexicanPhoneSchema` | `PERSON_NAME_INPUT_PROPS`, `EMAIL_INPUT_PROPS`, `PhoneInput` |
| `/superadmin/choferes/[id]` (`driver-detail-client.tsx`) | Nombre, celular, foto archivo | `personNameSchema`, `optionalMexicanPhoneSchema`, `validateImageBuffer` | `PERSON_NAME_INPUT_PROPS`, `PhoneInput`, `file` (JPEG/PNG/WebP) |
| `/superadmin/flota` (`vessel-form.tsx`, `vessel-status-form.tsx`) | Código, matrícula, nombre, color, capacidades, foto archivo, motivo estado | `vesselFormSchema` (`1–500` / `0–200`), `validateImageBuffer`, `longTextSchema(500)` | `VESSEL_*_INPUT_PROPS`, `file` (JPEG/PNG/WebP), `minLength=3`, `maxLength=500` |
| `/superadmin/tarifas` (`fare-change-panel.tsx`) | Nuevo monto, fecha vigencia | `pesoAmountSchema`, `validFrom` | `FARE_AMOUNT_INPUT_PROPS`, `datetime-local` (`2026..2099`) |
| `/superadmin/avisos` (`announcement-manager.tsx`, `schedule-panel.tsx`) | Título, mensaje, vigencias, motivo suspensión/extra | `shortTextSchema(3–120)`, `longTextSchema(5–1000)`, `shortTextSchema(300)` | `ANNOUNCEMENT_TITLE_INPUT_PROPS`, `ANNOUNCEMENT_MESSAGE_INPUT_PROPS`, `datetime-local` (`2026..2099`), `SHORT_REASON_INPUT_PROPS` |
| `/superadmin/computadoras` (`device-forms.tsx`) | Nombre de computadora | `shortTextSchema(2–60)` | `DEVICE_NAME_INPUT_PROPS` |
