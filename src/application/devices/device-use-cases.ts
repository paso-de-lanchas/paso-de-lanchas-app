import { z } from "zod";

import {
  canApproveDevice,
  canRevokeDevice,
  DEVICE_NAME_MAX_LENGTH,
  DEVICE_STATUSES,
  type DeviceStatus,
  isValidDeviceDock,
} from "@/domain/auth/authorized-device";
import { areaLabel, areasCompatible, type StaffArea } from "@/domain/auth/staff-area";
import { DomainError } from "@/domain/shared/domain-error";
import { shortTextSchema, uuidSchema } from "@/domain/shared/validators";

import { InputError, parseInput } from "../shared/input-error";
import type { Clock } from "../shared/ports";
import type { DockOption } from "../staff/ports";
import { vesselScopeInputSchema } from "../staff/staff-input";
import type { DeviceAdminRepository, DeviceView } from "./ports";

/**
 * Aprobar, renombrar y revocar las computadoras del muelle (RF-120, RF-121). Solo las usa el
 * superadministrador (lo verifica `assertRole("SUPERADMIN")` antes de llamarlas). Cada cambio
 * va con su evento de bitácora, que el repositorio guarda en la misma transacción.
 */

export interface DeviceDeps {
  devices: DeviceAdminRepository;
  clock: Clock;
}

export interface DeviceActor {
  id: string;
}

const nameSchema = shortTextSchema({
  min: 3,
  max: DEVICE_NAME_MAX_LENGTH,
  requiredMessage: "Escribe un nombre para reconocerla, por ejemplo «Taquilla COA 1».",
  tooLongMessage: `El nombre puede tener como máximo ${DEVICE_NAME_MAX_LENGTH} caracteres.`,
});

export const approveDeviceSchema = z.object({
  name: nameSchema,
  // Vacío = computadora de oficina (sin muelle).
  dockId: z
    .string()
    .trim()
    .optional()
    .transform((value) => value || null)
    .pipe(uuidSchema("Elige un muelle.").nullable()),
  vesselScope: vesselScopeInputSchema,
});

export interface ApproveDeviceInput {
  name: string;
  dockId?: string;
  vesselScope?: string;
}
export type ApproveDeviceField = keyof ApproveDeviceInput;

export const DEVICE_NOT_FOUND = new DomainError("DEVICE_NOT_FOUND", "No existe esa computadora.");
const DEVICE_CHANGED = new DomainError(
  "DEVICE_CHANGED",
  "La computadora cambió mientras tanto. Recarga la pantalla.",
);

async function findOrFail(devices: DeviceAdminRepository, id: unknown): Promise<DeviceView> {
  const parsed = z.uuid().safeParse(id);
  const device = parsed.success ? await devices.findById(parsed.data) : null;
  if (!device) throw DEVICE_NOT_FOUND;
  return device;
}

/** Lista por estado; un estado desconocido muestra las pendientes. */
export function createListDevices(deps: Pick<DeviceDeps, "devices">) {
  return async function listDevices(
    rawStatus: unknown,
  ): Promise<{ status: DeviceStatus; devices: DeviceView[]; docks: DockOption[] }> {
    const status = DEVICE_STATUSES.includes(rawStatus as DeviceStatus)
      ? (rawStatus as DeviceStatus)
      : "PENDING";
    const [devices, docks] = await Promise.all([
      deps.devices.list(status),
      deps.devices.listDocks(),
    ]);
    return { status, devices, docks };
  };
}

/** Vista completa de computadoras: solicitudes pendientes + aprobadas + revocadas + muelles. */
export function createListDevicesOverview(deps: Pick<DeviceDeps, "devices">) {
  return async function listDevicesOverview(): Promise<{
    pending: DeviceView[];
    approved: DeviceView[];
    revoked: DeviceView[];
    docks: DockOption[];
  }> {
    const [pending, approved, revoked, docks] = await Promise.all([
      deps.devices.list("PENDING"),
      deps.devices.list("APPROVED"),
      deps.devices.list("REVOKED"),
      deps.devices.listDocks(),
    ]);
    return { pending, approved, revoked, docks };
  };
}

/** Aprobar una solicitud asignándola a un muelle (o a la oficina del superadmin). */
export function createApproveDevice(deps: DeviceDeps) {
  return async function approveDevice(
    actor: DeviceActor,
    deviceId: unknown,
    input: ApproveDeviceInput,
  ): Promise<void> {
    const device = await findOrFail(deps.devices, deviceId);
    if (!canApproveDevice(device.status)) {
      throw new DomainError("DEVICE_NOT_PENDING", "Solo se aprueban solicitudes pendientes.");
    }
    const data = parseInput<ApproveDeviceField, typeof approveDeviceSchema>(
      approveDeviceSchema,
      input,
    );
    // La de un administrador solo puede ser de su propio muelle: con otro, el login la
    // rechazaría después (WRONG_DOCK).
    if (!isValidDeviceDock(device.requestedBy, data.dockId)) {
      throw new InputError<ApproveDeviceField>({
        dockId: "La computadora de un administrador debe ser del muelle de ese administrador.",
      });
    }
    if (data.dockId && !(await deps.devices.dockExists(data.dockId))) {
      throw new InputError<ApproveDeviceField>({ dockId: "Elige un muelle de la lista." });
    }

    const vesselScope: StaffArea = data.dockId === null ? null : data.vesselScope;
    if (
      device.requestedBy.role === "ADMIN" &&
      !areasCompatible(device.requestedBy.vesselScope, vesselScope)
    ) {
      throw new InputError<ApproveDeviceField>({
        vesselScope:
          "El área de la computadora no es compatible con el área del administrador que la solicitó.",
      });
    }

    const approved = await deps.devices.approve(
      device.id,
      {
        name: data.name,
        dockId: data.dockId,
        vesselScope,
        approvedById: actor.id,
        at: deps.clock.now(),
      },
      {
        userId: actor.id,
        action: "DEVICE_APPROVED",
        details: {
          dockId: data.dockId,
          vesselScope,
          name: data.name,
          requestedBy: device.requestedBy.email,
        },
      },
    );
    if (!approved) throw DEVICE_CHANGED;
  };
}

/** Revocar una computadora aprobada o rechazar una solicitud: sus sesiones dejan de servir. */
export function createRevokeDevice(deps: DeviceDeps) {
  return async function revokeDevice(actor: DeviceActor, deviceId: unknown): Promise<void> {
    const device = await findOrFail(deps.devices, deviceId);
    if (!canRevokeDevice(device.status)) {
      throw new DomainError("DEVICE_ALREADY_REVOKED", "La computadora ya está revocada.");
    }
    const revoked = await deps.devices.revoke(device.id, {
      userId: actor.id,
      action: "DEVICE_REVOKED",
      details: { from: device.status },
    });
    if (!revoked) throw DEVICE_CHANGED;
  };
}

/** Cambiar el nombre visible de una computadora pendiente o aprobada. */
export function createRenameDevice(deps: DeviceDeps) {
  return async function renameDevice(
    actor: DeviceActor,
    deviceId: unknown,
    rawName: string,
  ): Promise<void> {
    const device = await findOrFail(deps.devices, deviceId);
    const { name } = parseInput<"name", z.ZodObject<{ name: typeof nameSchema }>>(
      z.object({ name: nameSchema }),
      { name: rawName },
    );
    const renamed = await deps.devices.rename(device.id, name, {
      userId: actor.id,
      action: "DEVICE_RENAMED",
      details: { from: device.name, to: name },
    });
    if (!renamed) {
      throw new DomainError("DEVICE_REVOKED", "No se puede renombrar una computadora revocada.");
    }
  };
}

/**
 * Cambiar el área de operación de una computadora aprobada (General / Lanchas / Transbordador).
 * Cierra las sesiones ligadas a esa computadora y registra el cambio en la bitácora.
 */
export function createSetDeviceArea(deps: Pick<DeviceDeps, "devices">) {
  return async function setDeviceArea(
    actor: DeviceActor,
    deviceId: unknown,
    rawArea: unknown,
  ): Promise<StaffArea> {
    const device = await findOrFail(deps.devices, deviceId);
    if (device.status !== "APPROVED") {
      throw new DomainError(
        "DEVICE_NOT_APPROVED",
        "Solo se puede cambiar el área de una computadora autorizada.",
      );
    }
    const parsedArea = vesselScopeInputSchema.safeParse(rawArea ?? "");
    if (!parsedArea.success) {
      throw new DomainError(
        "INVALID_AREA",
        "Elige un área válida (General, Lanchas o Transbordador).",
      );
    }
    const nextArea = parsedArea.data;
    if (device.dockId === null && nextArea !== null) {
      throw new DomainError(
        "OFFICE_DEVICE_GENERAL_ONLY",
        "Una computadora de oficina solo puede operar en área General.",
      );
    }
    if (device.vesselScope === nextArea) {
      throw new DomainError("AREA_UNCHANGED", "La computadora ya tiene esa área.");
    }

    const updated = await deps.devices.setArea(device.id, nextArea, {
      userId: actor.id,
      action: "DEVICE_AREA_CHANGED",
      details: {
        from: areaLabel(device.vesselScope),
        to: areaLabel(nextArea),
        name: device.name,
      },
    });
    if (!updated) throw DEVICE_CHANGED;
    return nextArea;
  };
}
