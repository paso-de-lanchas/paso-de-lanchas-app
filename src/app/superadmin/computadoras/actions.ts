"use server";

import { revalidatePath } from "next/cache";

import type { ApproveDeviceField } from "@/application/devices/device-use-cases";
import { InputError } from "@/application/shared/input-error";
import { areaLabel, type StaffArea } from "@/domain/auth/staff-area";
import { DomainError } from "@/domain/shared/domain-error";
import { assertRole } from "@/lib/auth/require-role";
import {
  approveDevice,
  renameDevice,
  revokeDevice,
  setDeviceArea,
} from "@/lib/superadmin/devices";

const PATH = "/superadmin/computadoras";

export interface DeviceActionState {
  error?: string;
  fieldErrors?: Partial<Record<ApproveDeviceField, string>>;
  done?: string;
}

function failure(error: unknown): DeviceActionState {
  if (error instanceof InputError) return { fieldErrors: error.fieldErrors };
  if (error instanceof DomainError) return { error: error.message };
  throw error;
}

/** Aprobar asignando muelle (o la oficina del superadmin) y nombre (RF-121). */
export async function approveDeviceAction(
  deviceId: string,
  _prev: DeviceActionState,
  formData: FormData,
): Promise<DeviceActionState> {
  const actor = await assertRole("SUPERADMIN");
  try {
    await approveDevice(actor, deviceId, {
      name: String(formData.get("name") ?? ""),
      dockId: String(formData.get("dockId") ?? ""),
      vesselScope: String(formData.get("vesselScope") ?? ""),
    });
  } catch (error) {
    return failure(error);
  }
  revalidatePath(PATH);
  revalidatePath("/superadmin");
  return { done: "Computadora aprobada." };
}

/** Rechazar una solicitud pendiente (pasa a REVOKED y queda en bitácora). */
export async function rejectDeviceAction(deviceId: string): Promise<DeviceActionState> {
  const actor = await assertRole("SUPERADMIN");
  try {
    await revokeDevice(actor, deviceId);
  } catch (error) {
    return failure(error);
  }
  revalidatePath(PATH);
  revalidatePath("/superadmin");
  return { done: "Solicitud rechazada; esa computadora no podrá iniciar sesión." };
}

/** Revocar una computadora aprobada (RF-121): sus sesiones se cierran de inmediato. */
export async function revokeDeviceAction(deviceId: string): Promise<DeviceActionState> {
  const actor = await assertRole("SUPERADMIN");
  try {
    await revokeDevice(actor, deviceId);
  } catch (error) {
    return failure(error);
  }
  revalidatePath(PATH);
  revalidatePath("/superadmin");
  return { done: "Computadora revocada. Se cerraron sus sesiones." };
}

export async function renameDeviceAction(
  deviceId: string,
  _prev: DeviceActionState,
  formData: FormData,
): Promise<DeviceActionState> {
  const actor = await assertRole("SUPERADMIN");
  try {
    await renameDevice(actor, deviceId, String(formData.get("name") ?? ""));
  } catch (error) {
    return failure(error);
  }
  revalidatePath(PATH);
  return { done: "Nombre actualizado." };
}

/** Cambiar el área de operación de una computadora aprobada; cierra sus sesiones activas. */
export async function changeDeviceAreaAction(
  deviceId: string,
  _prev: DeviceActionState,
  formData: FormData,
): Promise<DeviceActionState> {
  const actor = await assertRole("SUPERADMIN");
  let nextArea: StaffArea;
  try {
    nextArea = await setDeviceArea(actor, deviceId, formData.get("vesselScope"));
  } catch (error) {
    return failure(error);
  }
  revalidatePath(PATH);
  return { done: `Área actualizada a ${areaLabel(nextArea)}. Se cerraron sus sesiones.` };
}
