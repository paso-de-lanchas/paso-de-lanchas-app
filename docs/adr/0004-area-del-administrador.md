# ADR 0004: Área del administrador (General, Lanchas o Transbordador)

- **Fecha:** 2026-12-07
- **Estado:** Aceptada
- **Autores:** Omar (Product Owner + Arquitectura), con Claude y Antigravity

## Contexto

Desde el ADR 0003 cada muelle opera dos filas independientes (Lancha y Transbordador), y un mismo administrador las
controla ambas desde la taquilla y la operación. En campo habrá **dos computadoras por muelle**: una donde aborda el
transbordador y otra donde pasa todo el flujo de las lanchas. Se necesitan administradores especializados sin perder
al administrador General, que ya funciona bien.

## Opciones consideradas

1. **Roles nuevos** (`ADMIN_BOAT`, `ADMIN_FERRY`): obliga a revisar las 44 verificaciones de rol en 20 archivos, el
   `proxy`, las redirecciones y las pruebas. Mucho riesgo para un cambio de alcance, no de permisos.
2. **Área como atributo del rol `ADMIN`** (elegida): mismo patrón que el muelle del administrador.

## Decisión

- Columna nullable `vessel_scope` (enum `vessel_kind`) en `users` y en `authorized_devices`
  (migración `20261207120000_area_del_administrador`). `NULL` = **General**: opera ambos tipos, como antes.
- Reglas puras en `src/domain/auth/staff-area.ts`:
  - `areasCompatible(usuario, computadora)`: incompatibles solo si ambas áreas existen y son distintas.
  - `effectiveArea = área del usuario ?? área de la computadora` (la más restrictiva).
  - `assertCanOperateKind` lanza `OUT_OF_AREA` ("Esta computadora solo opera lanchas / el transbordador").
- **Inicio de sesión:** `checkDevice` devuelve `WRONG_AREA` si un administrador especializado entra en una computadora
  de la otra área (`DEVICE_WRONG_AREA`, bitácora `LOGIN_REJECTED_DEVICE`). La solicitud de una computadora nueva
  hereda el área del administrador que la pide.
- **Fuente única:** `getCurrentStaffPost` devuelve `{ dockId, deviceId, area }`; el área nunca se toma del formulario
  ni de la URL.
- **Verificación en servidor:** taquilla (escanear, vender, cancelar), operación (confirmar o rechazar llegada y
  salida, abrir y cerrar abordaje, reordenar, formar fila, incidentes, terminar viaje como respaldo), lista de
  pasajeros y su CSV. Las pantallas muestran solo el tipo del área (sin selector `Lancha | Transbordador`, un solo
  panel en operación y conteos filtrados en `/admin`).
- **Sin cambios:** recargas, corte de caja (los turnos ya son por computadora), descuentos, mapa, chofer y pasajero.
  Lista de espera y servicio extraordinario siguen siendo del muelle.
- **Superadministrador:** elige el área al crear o editar un administrador (`STAFF_AREA_CHANGED`, cierra sus sesiones)
  y al aprobar o editar una computadora (`DEVICE_AREA_CHANGED`, cierra las sesiones de esa computadora). El área de una
  computadora debe ser compatible con la del administrador que la pidió; la de oficina es siempre General.

## Consecuencias

- Las cuentas y computadoras existentes quedan en General: nada cambia hasta que el superadministrador asigne áreas.
- Un administrador General que entra en una computadora de Transbordador opera solo el transbordador mientras esté
  en ella.
- Cada computadora conserva su propio turno de caja, así que cada área hace su corte por separado.
