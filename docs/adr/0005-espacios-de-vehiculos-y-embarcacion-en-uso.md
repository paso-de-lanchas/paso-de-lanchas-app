# ADR 0005: Espacios compartidos de vehículos y embarcación en uso del chofer

- **Fecha:** 2026-12-07
- **Estado:** Aceptada
- **Autores:** Omar (Product Owner + Arquitectura), con Claude y Antigravity

## Contexto

1. En el transbordador, autos y camionetas ocupan el mismo espacio (caben 15 en total, no 15 de cada uno), igual que
   motocicletas y bicicletas (10 en total). El modelo guardaba un cupo independiente por tipo de vehículo.
2. Un chofer podía tener varias embarcaciones asignadas y operar con cualquiera, y el superadministrador podía
   asignar a otro chofer una embarcación que ya se estaba usando, sin nada que impidiera operarla con dos choferes.

## Decisión

### Espacios de vehículos

- Enum `vehicle_space` (`CAR` = autos y camionetas, `SMALL` = motos y bicicletas) y columna `vehicle_types.space`.
- Las tablas por tipo (`vessel_vehicle_capacity`, `departure_vehicle_capacity`) se reemplazan por
  `vessel_vehicle_space_capacity` y `departure_vehicle_space_capacity` (`CHECK 0 <= occupied <= capacity`).
- La migración `20261207130000_espacios_vehiculos_y_embarcacion_en_uso` copia la capacidad mayor de cada grupo y, en
  salidas existentes, suma lo ocupado (si ya rebasaba, la capacidad de esa salida se ajusta para no sacar a nadie).
- El abordaje (QR y taquilla) ocupa y libera el espacio del tipo del vehículo dentro de la misma transacción y bloqueo
  de siempre (cero sobreventa).

### Embarcación en uso

- El superadministrador sigue dando **acceso** a una embarcación a varios choferes (`vessel_drivers`).
- `vessel_drivers.active_since` marca la embarcación **en uso**. Dos índices únicos parciales garantizan en la base
  que un chofer usa una sola embarcación y que una embarcación la usa un solo chofer.
- El chofer elige "Usar esta embarcación" o "Dejar de usar". Si la anterior está en fila, cambiar o soltar cancela su
  lugar y renumera la fila; en abordaje o en tránsito no se permite. No se libera por tiempo: solo al soltarla, al
  quitarle el acceso o al pasar la embarcación a mantenimiento o fuera de servicio.
- Declarar muelle, solicitar o cancelar salida y enviar GPS exigen que sea su embarcación en uso
  (`VESSEL_NOT_IN_USE`); terminar un viaje ya en tránsito siempre se permite.

## Consecuencias

- Las embarcaciones con una salida activa al migrar quedan en uso por su chofer para no interrumpir la operación; las
  demás las elige cada chofer al entrar.
- Un tipo de vehículo nuevo debe declarar su espacio (por defecto `CAR`).
