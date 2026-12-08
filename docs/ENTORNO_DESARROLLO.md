# Entorno de desarrollo — paso a paso

> Guía para que las 5 personas del equipo tengan **el mismo entorno** en su computadora, sepan **qué cuentas** hay que
> crear (y quién las crea) y entiendan **dónde vive la base de datos** en cada etapa.
> Versión 1.1 · 2026-11-17 · Sistema principal: Windows 10/11 (al final hay notas para macOS).

---

## 0. La idea en una tabla

| Dónde | Qué corre | Para qué | Quién lo usa |
|---|---|---|---|
| **Tu computadora (Docker)** | PostgreSQL 17, base de pruebas, Mailpit (correo falso), Adminer | Programar y probar sin internet ni costos | Todo el equipo |
| **Tu computadora (Node 24)** | La app Next.js (`npm run dev`) | Ver tus cambios al instante en `http://localhost:3000` | Todo el equipo |
| **GitHub Actions** | Lint, pruebas y build en cada pull request, con su propio PostgreSQL temporal | Que nada roto llegue a `develop` | Automático |
| **Neon (nube)** | PostgreSQL de **pruebas** (`develop`) y de **producción** (`main`) | La base que usa la app publicada | Solo la app desplegada |
| **Vercel (nube)** | La app publicada | Vista previa por PR, *staging* (`develop`) y producción (`main`) | Pasajeros, choferes, admins |

**Regla de oro:** cada quien programa contra **su propia base local en Docker**. Nadie se conecta a la base de la nube
desde su computadora, y nadie modifica tablas a mano: todo cambio de la base es una **migración de Prisma** que entra por
pull request.

---

## 1. Instalar en tu computadora (una sola vez)

Abre **PowerShell como administrador** (clic derecho en Inicio → *Terminal (administrador)*) y sigue el orden.

### 1.1 Revisar que la virtualización esté activa

Docker la necesita. Abre el **Administrador de tareas → Rendimiento → CPU** y busca **Virtualización: Habilitado**.
Si dice *Deshabilitado*, actívala en el BIOS (busca "Intel VT-x" o "AMD SVM" según tu equipo) y reinicia.

### 1.2 WSL 2 (Linux dentro de Windows, lo usa Docker)

```powershell
wsl --install
```

Reinicia la computadora. Al volver, se abrirá Ubuntu y te pedirá un usuario y contraseña de Linux (pueden ser
cualquiera; anótalos). Si ya lo tenías, solo actualiza:

```powershell
wsl --update
```

### 1.3 Git

```powershell
winget install --id Git.Git -e
```

Cierra y abre la terminal, y configura tu nombre y el **mismo correo de tu cuenta de GitHub**:

```powershell
git config --global user.name "Tu Nombre"
git config --global user.email "tu-correo-de-github@ejemplo.com"
git config --global init.defaultBranch main
```

### 1.4 Node.js 24 (LTS) con fnm

Usamos **Node 24 LTS** (soporte hasta abril de 2028, más que la duración del proyecto). Lo instalamos con **fnm** para que
todos tengan exactamente la misma versión; el repo trae el archivo `.node-version` y fnm la elige solo.

```powershell
winget install --id Schniz.fnm -e
```

Agrega fnm a tu terminal (una sola vez):

```powershell
if (!(Test-Path $PROFILE)) { New-Item -ItemType File -Path $PROFILE -Force }
Add-Content $PROFILE 'fnm env --use-on-cd --shell powershell | Out-String | Invoke-Expression'
```

Si PowerShell dice que no puede ejecutar scripts, ejecuta esto **una vez** y responde `S`:

```powershell
Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
```

Cierra y abre la terminal, e instala Node:

```powershell
fnm install 24
fnm default 24
node --version   # debe decir v24.x.x
npm --version
```

> Si ya tienes Node instalado con el instalador de nodejs.org y es versión 24, también sirve.

### 1.5 Docker Desktop

```powershell
winget install --id Docker.DockerDesktop -e
```

1. Reinicia si te lo pide y abre **Docker Desktop**.
2. Acepta los términos. Es **gratis** para uso personal y educativo; puedes omitir el inicio de sesión (*Skip*).
3. En **Settings → General** deja marcado **Use the WSL 2 based engine**.
4. Comprueba en la terminal:

```powershell
docker --version
docker compose version
docker run --rm hello-world
```

Si el último comando imprime *Hello from Docker!*, quedó listo.

### 1.6 Editor: Visual Studio Code

```powershell
winget install --id Microsoft.VisualStudioCode -e
```

Al abrir el repo, VS Code te ofrecerá instalar las **extensiones recomendadas** (vienen en `.vscode/extensions.json`):
ESLint, Prettier, Prisma, Tailwind CSS, Container Tools (Docker), EditorConfig, Playwright, Vitest y el corrector en
español. Acepta.

### 1.7 GitHub CLI (opcional, recomendado)

```powershell
winget install --id GitHub.cli -e
gh auth login
```

Sirve para abrir pull requests desde la terminal (`gh pr create`).

### 1.8 Comprobación final

```powershell
git --version; node --version; npm --version; docker --version; docker compose version
```

Si los cinco comandos responden, tu computadora está lista.

---

## 2. Cuentas: cuáles, quién y cuándo

**Hoy solo necesitas tu cuenta de GitHub.** Las demás las crea **una sola persona** (la dueña del servicio) cuando
llegue el sprint en que se usan, y luego invita al resto si el servicio lo permite. Así las claves no quedan regadas en
cuentas personales.

| Servicio | Para qué | Plan | Quién la crea | Cuándo |
|---|---|---|---|---|
| **GitHub** | Código, pull requests, CI | Gratis | Cada integrante (ya hecho) + **activar 2FA** | Ya |
| **Docker Desktop** | Entorno local | Gratis (personal/educativo) | Cada integrante, sin cuenta obligatoria | Ya |
| **Neon** | PostgreSQL en la nube | Free (100 proyectos, 1 GB por proyecto, 10 ramas) | Cova (dueña de la BD) e invita a Omar | Sprint del primer despliegue |
| **Vercel** | Publicar la app | Hobby gratis (ver nota) | Omar | Sprint del primer despliegue |
| **Mercado Pago Developers** | Recargas en línea en **modo prueba** | Gratis (cobra comisión solo en real) | Omar o Cova | Sprint de recargas en línea |
| **Brevo** | Enviar correos reales por SMTP (registro, verificación, recuperar contraseña) | Free | Omar | Sprint del primer despliegue |
| **Sentry** | Ver errores de la app publicada | Developer gratis (1 usuario) | Omar | Sprint del primer despliegue |
| **OpenFreeMap** | Mapa base (estilo OSM) | Gratis, **sin cuenta ni clave** | — | — |

Cómo crear cada una cuando toque:

1. **Neon** — entra a neon.com → *Sign up with GitHub* → *Create project* `paso-de-lanchas`, región **AWS US East**
   (la más cercana disponible), **Postgres 17**. Crea dos ramas: `production` (la principal) y `staging`. En
   *Settings → Members* invita a Omar. Copia las dos cadenas de conexión (*Connection string*, con *pooled* activado)
   **directo a Vercel**, nunca a un chat ni a un archivo del repo.
2. **Vercel** — vercel.com → *Sign up with GitHub* → *Add New → Project* → importa `paso-de-lanchas/paso-de-lanchas-app`.
   Rama de producción: `main`. En *Settings → Environment Variables* pega las variables de `.env.example` con los
   valores reales: las de **Production** usan la rama `production` de Neon y las de **Preview** la rama `staging`.
3. **Mercado Pago** — mercadopago.com.mx/developers → *Tus integraciones → Crear aplicación* (pagos en línea, Checkout
   Pro). En *Credenciales de prueba*, copia el **Access Token de prueba** a `MP_ACCESS_TOKEN` en `.env.local`. En
   *Webhooks → Configurar notificaciones*, habilita el evento `payment` y copia la clave de firma a
   `MP_WEBHOOK_SECRET`. Usa solo credenciales y usuarios de prueba; nunca pegues llaves reales en archivos del repo.
   En la nube, configura el webhook con la URL de *staging* de Vercel. Para probar localmente, expón el servidor con un
   túnel HTTPS temporal y configura la URL resultante como `APP_URL`; no subas esa URL ni las llaves.
4. **Brevo** — brevo.com → cuenta gratuita → verifica un remitente en *Senders* y genera una llave SMTP en
   *SMTP & API → SMTP* (ver sección 4.3 «Correo en producción con Brevo» más abajo).
5. **Sentry** — sentry.io → plan Developer → proyecto *Next.js*. El DSN va en Vercel.

> **Notas sobre Vercel Hobby** (a confirmar cuando despleguemos):
> - Vercel no permite desplegar en Hobby repos **privados** de una organización. El nuestro es **público**, así que debería
>   funcionar; si Vercel lo bloquea, desplegamos con GitHub Actions + Vercel CLI (gratis) o pasamos a Pro.
> - Hobby es para uso **no comercial**. Para el proyecto escolar está bien; si la app se usa en la operación real del
>   muelle cobrando a pasajeros, hay que pasar a **Vercel Pro** (de pago) o a otro hosting.

---

## 3. Primer arranque del proyecto

### 3.1 Clonar el repo

```powershell
cd $HOME\Documents
git clone https://github.com/paso-de-lanchas/paso-de-lanchas-app.git
cd paso-de-lanchas-app
code .
```

### 3.2 Crear tu archivo de variables

```powershell
Copy-Item .env.example .env.local
```

Los valores de base de datos y correo ya funcionan tal cual. Genera tus dos secretos locales utilizando el siguiente comando y pégalos en
`AUTH_SECRET` y `QR_SIGNING_SECRET`:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```
Sin esta variable, `/pasajero/qr` muestra "No pudimos activar tu QR".

`.env.local` está en `.gitignore`: **nunca** se sube. Si agregas una variable nueva, agrégala también (sin valor real)
a `.env.example` en tu pull request.

### 3.3 Levantar los servicios con Docker

Con **Docker Desktop abierto**:

```powershell
docker compose up -d
docker compose ps
```

Debes ver `db`, `db-test` y `mailpit` en estado *running (healthy)*. Qué quedó corriendo:

| Servicio | Dirección | Usuario / contraseña |
|---|---|---|
| PostgreSQL de desarrollo | `localhost:5434`, base `paso_lanchas` | `paso` / `paso_dev` |
| PostgreSQL de pruebas | `localhost:5435`, base `paso_lanchas_test` | `paso` / `paso_test` |
| Mailpit (correos atrapados) | http://localhost:8025 | — |
| Adminer (opcional) | http://localhost:8080 | servidor `db`, `paso` / `paso_dev` |

Adminer se enciende aparte, solo si quieres ver las tablas en el navegador:

```powershell
docker compose --profile tools up -d
```

Estas contraseñas son **solo para tu computadora**; en la nube son otras y nadie las tiene en su equipo.

### 3.4 Correr la app

Con los servicios de Docker encendidos:

```powershell
npm ci                        # instala dependencias exactas del package-lock.json (y genera el cliente de Prisma)
npm run db:migrate            # crea/actualiza las 32 tablas en TU base local
npm run db:seed               # carga datos de ejemplo (muelles, flota, tarifas, usuarios de prueba)
npm run dev:aprobar-computadoras  # (cuando la pidas) autoriza tu navegador para entrar como admin/superadmin
npm run dev                   # abre http://localhost:3000
```

Comprueba que todo quedó bien abriendo **http://localhost:3000/api/health**: debe decir
`{"status":"ok","database":"ok"}`. Las cuentas de prueba y su contraseña están al inicio de `prisma/seed.ts`.

Para las pruebas:

```powershell
npm run db:test:prepare       # una vez por sesión: prepara la base de pruebas (puerto 5435)
npm test                      # pruebas unitarias y de integración
npm run check                 # lint + tipos + pruebas: córrelo antes de abrir tu PR
```

**Alternativa todo en Docker** (si no quieres instalar Node o algo falla en tu equipo):

```powershell
docker compose --profile app up -d
docker compose logs -f app
```

Es más lento en Windows porque los archivos se comparten entre Windows y Linux; por eso la opción recomendada es Node en
tu computadora y solo los servicios en Docker.

### 3.5 Apagar

```powershell
docker compose stop        # pausa; los datos se quedan
docker compose down        # apaga y quita contenedores; los datos se quedan
docker compose down -v     # apaga y BORRA tu base local (para empezar de cero)
```

---

## 4. Cómo se "sube" la base de datos

La base **no se sube como archivo**. Lo que viaja por GitHub es la **definición** de la base y sus cambios:

```
prisma/schema.prisma           ← el modelo (traducción del relacional v2.1: 32 tablas)
prisma/migrations/2026…_init/  ← cada cambio, como SQL generado por Prisma
prisma/seed.ts                 ← datos de ejemplo (nunca datos reales)
```

### 4.1 El recorrido de un cambio en la base

1. **En tu rama** cambias `schema.prisma` (por ejemplo, agregar `priority` a `waitlist_entries`).
2. Ejecutas `npx prisma migrate dev --name agregar-prioridad-lista-espera`. Prisma crea la carpeta de migración y la
   aplica en **tu** base local de Docker.
3. Haces commit del esquema **y** de la carpeta de migración, y abres el pull request.
4. **GitHub Actions** levanta un PostgreSQL temporal, aplica todas las migraciones desde cero y corre las pruebas. Si
   falla, el PR no se puede fusionar.
5. Cova (o quien revise de otra área) revisa el SQL de la migración.
6. Al publicarse en Vercel la rama configurada como **Production Branch**, el *Build Command* del proyecto aplica las
   migraciones antes de compilar:
   `if [ "$VERCEL_ENV" = "production" ]; then npx prisma migrate deploy; fi && npm run build`
   (se configuró el 2026-12-03; antes el build solo hacía `next build` y **no** migraba). Las vistas previas de cada PR
   (`VERCEL_ENV=preview`) **no** migran, para que un PR sin fusionar no cambie la base.
7. Si `develop` no es la Production Branch de Vercel (o la vista previa usa otra base), aplica las migraciones a mano
   con la cadena **directa** de Neon (la que no dice `-pooler`), y borra la variable al terminar:
   `$env:DATABASE_URL = 'postgresql://…'; npx prisma migrate deploy; Remove-Item Env:DATABASE_URL`.
   Todas las migraciones deben ser aditivas (columnas nuevas opcionales o con valor por defecto) para poder aplicarse
   antes de fusionar sin romper la versión publicada.

Cuando hagas `git pull` y entren migraciones de tus compañeros, ejecuta otra vez `npx prisma migrate dev` para ponerte
al día.

### 4.2 Reglas

- **Nunca** edites tablas a mano en Neon ni en Adminer para "arreglar" algo: haz una migración.
- **Nunca** modifiques una migración que ya está en `develop`; crea una nueva.
- **Nunca** copies datos reales de pasajeros a tu computadora. Para probar, usa el *seed*.
- Si tu base local se descompone: `docker compose down -v`, `docker compose up -d`, `npx prisma migrate dev` y
  `npm run db:seed`.
- Las cadenas de conexión de Neon solo existen en **Vercel** y en los **secretos de GitHub**
  (*Settings → Secrets and variables → Actions*), que administra Omar.

### 4.3 Correo en producción con Brevo

En desarrollo local la app manda correos a **Mailpit** (`localhost:1025`, bandeja en http://localhost:8025). En
producción (`NODE_ENV=production`), la app rechaza `localhost` y credenciales vacías al enviar correos, así que hay que
configurar **Brevo** por SMTP en Vercel:

1. Crea una cuenta gratuita en **brevo.com**.
2. Verifica un remitente en **Senders, Domains & Dedicated IPs → Senders** (es el correo que aparecerá en `MAIL_FROM`).
3. Genera una llave SMTP en **SMTP & API → pestaña SMTP → Generate a new SMTP key** y anota el **Login** (del tipo
   `xxxxx@smtp-brevo.com`) y la **llave SMTP**.
4. Configura estas variables en **Vercel → Settings → Environment Variables** (y vuelve a desplegar):
   - `SMTP_HOST="smtp-relay.brevo.com"`
   - `SMTP_PORT="587"` (usa STARTTLS obligatorio; si usas `465`, usa SSL/TLS directo)
   - `SMTP_USER="<login SMTP de Brevo, p. ej. xxxxx@smtp-brevo.com>"`
   - `SMTP_PASSWORD="<llave SMTP de Brevo>"`
   - `MAIL_FROM="Paso de Lanchas <remitente-verificado@…>"`
   - `APP_URL="<URL de producción en Vercel>"` (los enlaces de confirmación y recuperación de contraseña usan `APP_URL`)
5. Prueba el envío desde tu computadora (en PowerShell, borrando la llave al terminar):

```powershell
$env:SMTP_HOST = 'smtp-relay.brevo.com'; $env:SMTP_PORT = '587'; $env:SMTP_USER = 'xxxxx@smtp-brevo.com'; $env:SMTP_PASSWORD = '<llave-smtp>'; $env:MAIL_FROM = 'Paso de Lanchas <remitente-verificado@ejemplo.com>'; npm run correo:prueba -- tu-correo@ejemplo.com; Remove-Item Env:SMTP_HOST,Env:SMTP_PORT,Env:SMTP_USER,Env:SMTP_PASSWORD,Env:MAIL_FROM
```

> **Nota sobre entregabilidad:** con un remitente de Gmail o Hotmail sin dominio propio, algunos correos pueden caer en
> spam. Cuando el proyecto tenga dominio propio, autentícalo en Brevo configurando los registros **SPF y DKIM**.

### 4.4 Puesta en marcha de producción

Para inicializar una base de producción en **Neon** (sin cuentas de prueba y aprobando la primera computadora del
superadministrador), corre estos pasos desde PowerShell usando la cadena **directa** de Neon (sin `-pooler`) y
**borrando siempre `Env:DATABASE_URL` al terminar**. El script `prod:arranque` nunca lee `.env.local`, pide confirmación
exacta `SI, <host>` antes de escribir y bloquea bases locales salvo que pases `--permitir-local`.

1. **Aplicar migraciones** (ver paso 4.1):
   ```powershell
   $env:DATABASE_URL = 'postgresql://…'; npx prisma migrate deploy; Remove-Item Env:DATABASE_URL
   ```
2. **Revisar el estado de la base** (solo lectura):
   ```powershell
   $env:DATABASE_URL = 'postgresql://…'; npm run prod:arranque -- estado; Remove-Item Env:DATABASE_URL
   ```
3. **Cargar o completar catálogos mínimos** (muelles con coordenadas reales, horarios, tipos de vehículo, parámetros y
   tarifas iniciales sin pisar tarifas vigentes existentes):
   ```powershell
   $env:DATABASE_URL = 'postgresql://…'; npm run prod:arranque -- catalogos; Remove-Item Env:DATABASE_URL
   ```
   *(Si la base todavía no tiene ningún `SUPERADMIN`, las tarifas iniciales se omiten porque `fares.created_by` requiere
   un usuario; vuelve a ejecutar `catalogos` justo después del paso 4 para completarlas.)*
4. **Crear la cuenta del superadministrador real** (imprime la contraseña temporal una sola vez):
   ```powershell
   $env:DATABASE_URL = 'postgresql://…'; npm run prod:arranque -- superadmin --email tu-correo@dominio.com --nombre "Tu Nombre Completo"; Remove-Item Env:DATABASE_URL
   ```
   *(Si en el paso 3 faltaron tarifas por falta de `SUPERADMIN`, repite ahora `catalogos` y borra `Env:DATABASE_URL`.)*
5. **Generar la solicitud de computadora:** abre la URL de producción en el navegador de la oficina del superadmin e
   intenta iniciar sesión con el correo y la contraseña temporal. La app guardará la cookie de dispositivo y creará una
   solicitud `PENDING`.
6. **Aprobar la computadora del superadministrador** (solo aprueba pendientes de una cuenta `SUPERADMIN` activa):
   ```powershell
   $env:DATABASE_URL = 'postgresql://…'; npm run prod:arranque -- aprobar-computadora --email tu-correo@dominio.com; Remove-Item Env:DATABASE_URL
   ```
7. **Primer inicio de sesión y cambio de contraseña:** vuelve al navegador, inicia sesión en producción y cambia la
   contraseña temporal por una definitiva.
8. **Alta de personal y computadoras del muelle:** desde `/superadmin/personal` crea las cuentas de administradores y
   choferes, y desde `/superadmin/computadoras` aprueba las computadoras de cada taquilla.
9. **Configurar Brevo y probar correo real:** carga las variables `SMTP_*`, `MAIL_FROM` y `APP_URL` en Vercel (sección
   4.3) y verifica con `npm run correo:prueba -- destino@correo.com`.

*(Opcional)* Si en algún momento quedaron cuentas de prueba `@pasolanchas.test` en producción, puedes listarlas y
desactivarlas (sin borrarlas, respetando la bitácora inmutable) cerrando sus sesiones:

```powershell
$env:DATABASE_URL = 'postgresql://…'; npm run prod:arranque -- retirar-cuentas-de-prueba; Remove-Item Env:DATABASE_URL
$env:DATABASE_URL = 'postgresql://…'; npm run prod:arranque -- retirar-cuentas-de-prueba --confirmar; Remove-Item Env:DATABASE_URL
```

### 4.5 Almacenamiento privado de archivos (Vercel Blob)

Las credenciales de descuento (Estudiante/INAPAM), las fotos de vehículos y las fotos de perfil se
guardan con `access: "private"` mediante `@vercel/blob` y solo se sirven por rutas API protegidas
(`Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`).

- **En tu computadora (desarrollo y pruebas):** **no hace falta** crear un Blob Store ni definir
  `BLOB_READ_WRITE_TOKEN`. Cuando la variable no existe y `NODE_ENV !== "production"`, la app usa
  `LocalFileStorage` en la carpeta `uploads/` (ignorada por `.gitignore`).
- **En producción (Vercel):** el sistema de archivos de Vercel es efímero y de solo lectura, por lo
  que en producción sin `BLOB_STORE_ID` ni `BLOB_READ_WRITE_TOKEN` la subida falla con un mensaje claro.
  Para activarlo:
  1. Entra a tu proyecto en **Vercel → Storage → Create Database → Blob → Create**.
  2. Elige un nombre (p. ej. `paso-de-lanchas-private`) y **conéctalo al proyecto** (`Production` y
     `Preview`), con acceso **Private**. Vercel agrega automáticamente **`BLOB_STORE_ID`** (la conexión
     actual, que se autentica con el token OIDC del despliegue, sin secreto guardado) o, en
     conexiones antiguas, `BLOB_READ_WRITE_TOKEN`. La app acepta cualquiera de las dos.
  3. Vuelve a desplegar si ya había un despliegue activo.
- **Privacidad (LFPDPPP):** los archivos se guardan bajo `credentials/`, `vehicles/` y `profiles/`
  con nombres UUID aleatorios sin datos personales. Al aprobar, rechazar o vencer una credencial,
  el archivo se conserva mientras el equipo/PO define el plazo formal de retención y borrado
  conforme a LFPDPPP.

### 4.5 bis Cobros de prueba en Vercel (Mercado Pago sin dinero real)

Por defecto la app corre en modo prueba (`MP_MODE="sandbox"`). **Desde 2026 Mercado Pago entrega las
credenciales de prueba con el prefijo `APP_USR-`** (el mismo que producción; son de la cuenta vendedora
de prueba que se crea con la aplicación), así que el prefijo ya no distingue prueba de producción:
en `sandbox` se aceptan `APP_USR-` y los antiguos `TEST-`. **Copia siempre el token de «Credenciales de
prueba»**: un token de producción con `MP_MODE="sandbox"` cobraría dinero real.

1. En la aplicación (**API de Preferences**, Checkout Pro) copia el Access Token de **Credenciales de
   prueba**.
2. *Webhooks → Configurar notificaciones → Modo de prueba*: URL `<APP_URL>/api/payments/webhook`, solo
   el evento **Pagos (legacy)** (tipo `payment`), y copia la clave secreta.
3. *Cuentas de prueba*: crea una cuenta **Comprador** de México.
4. En Vercel (Production y/o Preview): `MP_MODE="sandbox"`, `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET` y
   `APP_URL` con la URL HTTPS; vuelve a desplegar.
5. Recarga como pasajero, inicia sesión en Mercado Pago con la cuenta compradora de prueba y paga con
   una tarjeta de prueba (Mastercard `5474 9254 3267 0366` o Visa `4075 5957 1648 3764`, CVV `123`,
   `11/30`). El nombre del titular decide el resultado: `APRO` aprobado, `CONT` pendiente, `OTHE`
   rechazado.

Con credenciales `APP_USR-` de prueba el pasajero va al `init_point` normal (los pagos son de prueba
porque el vendedor es de prueba); con las antiguas `TEST-` va al `sandbox_init_point`. En modo prueba
no se prellena el correo del pasajero, porque Mercado Pago rechaza mezclar cuentas reales y de prueba.

### 4.6 Cobrar con dinero real (Mercado Pago en producción)

Para cobrar dinero real en producción sigue estos pasos:

1. **Activa tu cuenta de Mercado Pago para cobrar:** completa la verificación de identidad, cuenta
   bancaria de retiro y datos fiscales en tu cuenta de Mercado Pago México.
2. **Crea o abre tu aplicación en Mercado Pago Developers:** entra a
   mercadopago.com.mx/developers → **Tus integraciones** → selecciona o crea la aplicación de
   *Pagos en línea (Checkout Pro)*.
3. **Copia las credenciales de PRODUCCIÓN:** en *Credenciales de producción* copia el **Access Token**
   (empieza con `APP_USR-`). **Nunca** lo pegues en `.env.local` ni en el repositorio.
4. **Configura las variables en Vercel** (*Settings → Environment Variables*, solo en **Production**):
   - `MP_MODE="production"`
   - `MP_ACCESS_TOKEN="APP_USR-…"` (el Access Token de producción)
   - `MP_WEBHOOK_SECRET="<clave secreta de firma de Webhooks>"`
   - `APP_URL="<URL pública HTTPS de producción en Vercel>"`
   *(Si el modo y el prefijo del token no coinciden —por ejemplo `MP_MODE=production` con un token
   `TEST-`—, la pasarela rechaza la operación con un error de configuración sin mostrar el token.)*
5. **Registra la URL de notificaciones (Webhook):** en *Webhooks → Configurar notificaciones* (modo
   producción), registra `<APP_URL>/api/payments/webhook`, activa el evento **`payment`** (`Pagos`)
   y guarda la clave secreta resultante en `MP_WEBHOOK_SECRET` en Vercel. Vuelve a desplegar.
6. **Prueba controlada con dinero real:** realiza una recarga real por el monto mínimo (p. ej. $10
   MXN), verifica que el webhook acredite el saldo una sola vez y aparezca en `/pasajero/saldo` y en
   la bitácora (`TOPUP_ONLINE_CONFIRMED`), y después **reembolsa ese cobro** desde el panel de
   Mercado Pago.

### 4.7 Notificaciones Web Push (VAPID)

Las notificaciones Web Push al celular del pasajero son **opcionales**: sin llaves VAPID la app
funciona normal y las notificaciones siguen apareciendo en `/pasajero/notificaciones`.

1. **Generar el par de llaves VAPID** (una sola vez por entorno):
   ```powershell
   npx web-push generate-vapid-keys
   ```
2. **Cargar las variables en Vercel** (*Settings → Environment Variables*, en Production y/o Preview)
   o en tu `.env.local` para pruebas locales:
   - `VAPID_PUBLIC_KEY="<llave pública generada>"`
   - `VAPID_PRIVATE_KEY="<llave privada generada>"` *(secreto: nunca la subas al repositorio)*
   - `VAPID_SUBJECT="mailto:soporte@tu-dominio.com"` *(o la URL `https://` de producción)*
   La llave pública **no** usa `NEXT_PUBLIC_*`: el navegador la consulta en `GET /api/push/llave-publica`,
   así que se puede rotar en Vercel sin recompilar el cliente.
3. **Probar push en local:** el service worker (`src/app/sw.ts`) **no se registra** en `npm run dev`.
   Para probar la suscripción y la entrega real en tu computadora, compila y arranca en modo
   producción y ábrelo en **Chrome** (`http://localhost:3000` cuenta como contexto seguro):
   ```powershell
   npm run build
   npm run start
   ```
   Entra como pasajero a `/pasajero/cuenta` (o `/pasajero/notificaciones`), pulsa **«Activar
   notificaciones en este celular»**, acepta el permiso del navegador y luego publica un aviso o
   cambia una tarifa desde `/superadmin`. En iPhone (iOS 16.4+) es indispensable instalar primero
   la app en la pantalla de inicio (*Compartir → Agregar a pantalla de inicio*).

---

## 5. Rutina diaria

```powershell
# 1. Abrir Docker Desktop
git switch develop
git pull
git switch -c feature/23-escaneo-qr-admin     # tu rama, con el número del issue
docker compose up -d
npm run db:migrate                            # por si entraron migraciones nuevas
npm run dev

# ... programar, probar ...
npm run check
git add .
git commit -m "feat(boarding): cobrar y asignar lugar al escanear QR"
git push -u origin feature/23-escaneo-qr-admin
gh pr create --base develop                   # o desde la página de GitHub
```

---

## 6. Problemas comunes

| Síntoma | Causa probable | Solución |
|---|---|---|
| `docker: command not found` / Docker no abre | Docker Desktop cerrado o WSL viejo | Abre Docker Desktop; ejecuta `wsl --update` |
| *Virtualization support not detected* | Virtualización apagada en BIOS | Paso 1.1 |
| `port 5434 is already allocated` o `Authentication failed` en la base | Otro programa usa ese puerto | Crea un archivo `.env` junto a `compose.yaml` con `DB_PORT=5436` y cambia el puerto en `DATABASE_URL` de tu `.env.local`. (Por eso el proyecto no usa el 5432: lo ocupa PostgreSQL si lo instalaste en Windows.) |
| `fnm` no se reconoce | No se agregó al perfil de PowerShell | Repite el paso 1.4 y abre una terminal nueva |
| `Can't reach database server at localhost:5434` | Los contenedores no están encendidos | `docker compose up -d` y `docker compose ps` |
| Los cambios no se recargan con `--profile app` | Windows no avisa los cambios a Docker | Ya está activado el *polling*; si sigue lento, usa Node local (3.4) |
| Archivos con todas las líneas cambiadas en el PR | Finales de línea CRLF | El repo fuerza LF con `.gitattributes`; ejecuta `git add --renormalize .` |
| Docker ocupa mucho disco | Imágenes viejas | `docker system prune` (no borra tus volúmenes) |

---

## 7. Notas para macOS

- En lugar de `winget` usa Homebrew: `brew install git fnm gh` y `brew install --cask docker visual-studio-code`.
- No necesitas WSL. Agrega fnm a tu terminal con `echo 'eval "$(fnm env --use-on-cd)"' >> ~/.zshrc`.
- `Copy-Item .env.example .env.local` se escribe `cp .env.example .env.local`.

---

## 8. Decisiones pendientes que afectan el entorno

| Tema | Situación | Propuesta |
|---|---|---|
| **Login** | Auth.js pasó a mantenimiento en 2025. | **Decidido** (ADR 0002, 2026-11-22): login propio con Argon2 y sesiones en nuestra tabla `sessions`; no se instala librería. |
| **Pasarela de pago** | El stack dice "Mercado Pago o Stripe". | Mercado Pago: es la opción común en México y acepta tarjetas, OXXO y saldo de la app. |
| **Versión de Node** | Node 26 ya es LTS activo (octubre 2026); Node 24 sigue con soporte hasta abril de 2028. | Quedarnos en 24 mientras las librerías del stack lo soporten mejor; revisarlo al cierre del semestre. |
| **Hosting de producción** | Vercel Hobby es no comercial. | Si se usa en la operación real, presupuestar Vercel Pro o mover a otro hosting. |
