"use server";

import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";

import { updateProfile } from "@/application/account/update-profile";
import { uploadValidatedImage } from "@/application/files/file-storage";
import { createUpdateNotificationPreferences } from "@/application/notifications/update-notification-preferences";
import { DomainError } from "@/domain/shared/domain-error";
import { PrismaAccountRepository } from "@/infrastructure/account/prisma-account-repository";
import { getFileStorage } from "@/infrastructure/files/file-storage-factory";
import { PrismaNotificationRepository } from "@/infrastructure/notifications/prisma-notification-repository";
import { signOutPassengerEverywhere } from "@/lib/auth/auth";
import { assertRole } from "@/lib/auth/require-role";

export interface ProfileActionState {
  status: "idle" | "success" | "error";
  message?: string;
}

export interface NotificationPreferencesActionState {
  status: "idle" | "success" | "error";
  enabled: boolean;
  message?: string;
}

export async function updatePassengerProfileAction(
  _prevState: ProfileActionState,
  formData: FormData,
): Promise<ProfileActionState> {
  const sessionUser = await assertRole("PASSENGER");
  const repo = new PrismaAccountRepository();

  try {
    await updateProfile(repo, sessionUser.id, {
      fullName: formData.get("fullName"),
      phone: formData.get("phone"),
    });

    revalidatePath("/pasajero/cuenta");
    return {
      status: "success",
      message: "Tus datos personales se actualizaron correctamente.",
    };
  } catch (error) {
    if (error instanceof DomainError) {
      return { status: "error", message: error.message };
    }
    return {
      status: "error",
      message: "Ocurrió un problema al guardar los cambios. Intenta de nuevo.",
    };
  }
}

export interface ProfilePhotoActionState {
  status: "idle" | "success" | "error";
  message?: string;
}

export async function updateProfilePhotoAction(
  _prevState: ProfilePhotoActionState,
  formData: FormData,
): Promise<ProfilePhotoActionState> {
  const sessionUser = await assertRole("PASSENGER");
  const repo = new PrismaAccountRepository();
  const intent = String(formData.get("intent") ?? "upload");

  const current = await repo.findById(sessionUser.id);
  if (!current) {
    return { status: "error", message: "No se encontró tu cuenta." };
  }

  if (intent === "remove") {
    try {
      await repo.updatePhotoUrl(sessionUser.id, null);
      if (current.photoUrl) {
        await getFileStorage().delete(current.photoUrl);
      }
      revalidatePath("/pasajero/cuenta");
      revalidatePath("/pasajero");
      return { status: "success", message: "Tu foto de perfil fue eliminada." };
    } catch {
      return { status: "error", message: "No pudimos eliminar tu foto. Intenta de nuevo." };
    }
  }

  const fileEntry = formData.get("profilePhoto");
  if (!(fileEntry instanceof File) || fileEntry.size === 0) {
    return { status: "error", message: "Selecciona una imagen JPEG, PNG o WebP." };
  }

  let uploadedPathname: string | null = null;
  try {
    uploadedPathname = await uploadValidatedImage(getFileStorage(), "profiles", fileEntry);
    await repo.updatePhotoUrl(sessionUser.id, uploadedPathname);
    if (current.photoUrl && current.photoUrl !== uploadedPathname) {
      await getFileStorage().delete(current.photoUrl);
    }
    revalidatePath("/pasajero/cuenta");
    revalidatePath("/pasajero");
    return { status: "success", message: "Tu foto de perfil se actualizó correctamente." };
  } catch (error) {
    if (uploadedPathname) {
      await getFileStorage().delete(uploadedPathname);
    }
    if (error instanceof DomainError) {
      return { status: "error", message: error.message };
    }
    return { status: "error", message: "No se pudo subir la foto. Intenta de nuevo." };
  }
}

export async function updateNotificationPreferencesAction(
  enabled: boolean,
): Promise<NotificationPreferencesActionState> {
  const sessionUser = await assertRole("PASSENGER");
  const repo = new PrismaNotificationRepository();

  try {
    const saved = await createUpdateNotificationPreferences({ repo })({ enabled }, sessionUser.id);
    revalidatePath("/pasajero/cuenta");
    revalidatePath("/pasajero");
    return {
      status: "success",
      enabled: saved,
      message: saved
        ? "Notificaciones activadas. Recibirás avisos de saldo y viajes."
        : "Notificaciones desactivadas. Ya no recibirás nuevos avisos.",
    };
  } catch (error) {
    if (error instanceof DomainError) {
      return { status: "error", enabled: !enabled, message: error.message };
    }
    return {
      status: "error",
      enabled: !enabled,
      message: "No se pudo actualizar tu preferencia de notificaciones.",
    };
  }
}

export async function signOutEverywhereAction(): Promise<void> {
  const sessionUser = await assertRole("PASSENGER");
  await signOutPassengerEverywhere({ id: sessionUser.id, role: sessionUser.role });
  redirect("/login?sesion=cerrada-todos", RedirectType.replace);
}
