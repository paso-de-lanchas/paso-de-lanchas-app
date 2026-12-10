"use server";

import { revalidatePath } from "next/cache";

import { InputError } from "@/application/shared/input-error";
import type { NewStaffField } from "@/application/staff/staff-input";
import { areaLabel, type StaffArea } from "@/domain/auth/staff-area";
import { DomainError } from "@/domain/shared/domain-error";
import type { StaffStatusChange } from "@/domain/staff/staff-rules";
import { assertRole } from "@/lib/auth/require-role";
import {
  createStaffAccount,
  resetStaffPassword,
  setStaffArea,
  setStaffStatus,
  unlockStaffAccount,
} from "@/lib/superadmin/staff";

const LIST_PATH = "/superadmin/personal";

export interface CreateStaffState {
  error?: string;
  fieldErrors?: Partial<Record<NewStaffField, string>>;
  values?: Record<NewStaffField, string>;
  created?: {
    id: string;
    fullName: string;
    email: string;
    emailSent: boolean;
    temporaryPassword?: string;
  };
}

/**
 * Alta de administrador o chofer (RF-116, RF-117).
 * Envía invitación con enlace de un solo uso (48 h); si el correo falla, devuelve una contraseña
 * temporal de respaldo una sola vez.
 */
export async function createStaffAction(
  _prev: CreateStaffState,
  formData: FormData,
): Promise<CreateStaffState> {
  const actor = await assertRole("SUPERADMIN");
  const values: Record<NewStaffField, string> = {
    fullName: String(formData.get("fullName") ?? ""),
    email: String(formData.get("email") ?? ""),
    phone: String(formData.get("phone") ?? ""),
    role: String(formData.get("role") ?? ""),
    dockId: String(formData.get("dockId") ?? ""),
    vesselScope: String(formData.get("vesselScope") ?? ""),
  };
  try {
    const result = await createStaffAccount(actor, values);
    revalidatePath(LIST_PATH);
    revalidatePath("/superadmin");
    return {
      created: {
        id: result.id,
        fullName: values.fullName.trim(),
        email: values.email.trim().toLowerCase(),
        emailSent: result.emailSent,
        temporaryPassword: result.temporaryPassword,
      },
    };
  } catch (error) {
    if (error instanceof InputError) return { fieldErrors: error.fieldErrors, values };
    if (error instanceof DomainError) return { error: error.message, values };
    throw error;
  }
}

export interface StaffActionState {
  error?: string;
  done?: string;
  temporaryPassword?: string;
  emailSent?: boolean;
  targetEmail?: string;
}

function failure(error: unknown): StaffActionState {
  if (error instanceof DomainError) return { error: error.message };
  throw error;
}

/**
 * Desactivar o reactivar (RF-118). `change` viene del botón que se presionó; el caso de uso
 * rechaza cualquier valor que no sea DEACTIVATE o REACTIVATE.
 */
export async function changeStaffStatusAction(
  staffId: string,
  _prev: StaffActionState,
  formData: FormData,
): Promise<StaffActionState> {
  const actor = await assertRole("SUPERADMIN");
  let change: StaffStatusChange;
  try {
    change = await setStaffStatus(actor, staffId, formData.get("change"));
  } catch (error) {
    return failure(error);
  }
  revalidatePath(LIST_PATH);
  revalidatePath(`${LIST_PATH}/${staffId}`);
  revalidatePath("/superadmin");
  return {
    done:
      change === "DEACTIVATE"
        ? "Cuenta desactivada. Se cerraron sus sesiones."
        : "Cuenta reactivada.",
  };
}

/** Cambiar el área de operación de un administrador; cierra sus sesiones activas. */
export async function changeStaffAreaAction(
  staffId: string,
  _prev: StaffActionState,
  formData: FormData,
): Promise<StaffActionState> {
  const actor = await assertRole("SUPERADMIN");
  let nextArea: StaffArea;
  try {
    nextArea = await setStaffArea(actor, staffId, formData.get("vesselScope"));
  } catch (error) {
    return failure(error);
  }
  revalidatePath(LIST_PATH);
  revalidatePath(`${LIST_PATH}/${staffId}`);
  revalidatePath("/superadmin");
  return {
    done: `Área actualizada a ${areaLabel(nextArea)}. Se cerraron sus sesiones.`,
  };
}

/** Quitar el bloqueo por intentos fallidos (RF-118). */
export async function unlockStaffAction(staffId: string): Promise<StaffActionState> {
  const actor = await assertRole("SUPERADMIN");
  try {
    await unlockStaffAccount(actor, staffId);
  } catch (error) {
    return failure(error);
  }
  revalidatePath(LIST_PATH);
  revalidatePath(`${LIST_PATH}/${staffId}`);
  revalidatePath("/superadmin");
  return { done: "Cuenta desbloqueada: ya puede intentar entrar de nuevo." };
}

/**
 * Restablecer el acceso del personal (RF-119): cierra sesiones y envía enlace de un solo uso
 * (30 min). Si el correo falla, devuelve contraseña temporal de respaldo una sola vez.
 */
export async function resetStaffPasswordAction(
  staffId: string,
  _prev?: StaffActionState,
  formData?: FormData,
): Promise<StaffActionState> {
  const actor = await assertRole("SUPERADMIN");
  const targetEmail = formData ? String(formData.get("email") ?? "") || undefined : undefined;
  try {
    const result = await resetStaffPassword(actor, staffId);
    revalidatePath(LIST_PATH);
    revalidatePath(`${LIST_PATH}/${staffId}`);
    revalidatePath("/superadmin");
    return {
      ...result,
      targetEmail,
      done: result.emailSent
        ? "Se envió un enlace de restablecimiento de un solo uso (30 min) y se cerraron sus sesiones."
        : "Se cerraron sus sesiones. No se pudo enviar el correo: entrega la contraseña temporal de respaldo.",
    };
  } catch (error) {
    return failure(error);
  }
}
