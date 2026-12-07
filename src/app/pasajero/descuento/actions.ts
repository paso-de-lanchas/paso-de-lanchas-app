"use server";

import { revalidatePath } from "next/cache";

import {
  createReplaceDiscountCredential,
  createWithdrawDiscountRequest,
} from "@/application/account/manage-pending-discount";
import { requestDiscount } from "@/application/account/request-discount";
import { DomainError } from "@/domain/shared/domain-error";
import {
  deletePrivateCredentialFile,
  PrismaDiscountRepository,
  savePrivateCredentialFile,
} from "@/infrastructure/account/prisma-discount-repository";
import { getFileStorage } from "@/infrastructure/files/file-storage-factory";
import { assertRole } from "@/lib/auth/require-role";

export interface DiscountRequestActionState {
  status: "idle" | "success" | "error";
  message?: string;
}

function revalidateDiscountPaths() {
  revalidatePath("/pasajero/descuento");
  revalidatePath("/admin/descuentos");
  revalidatePath("/superadmin/descuentos");
}

export async function submitDiscountRequestAction(
  _prevState: DiscountRequestActionState,
  formData: FormData,
): Promise<DiscountRequestActionState> {
  const passenger = await assertRole("PASSENGER");

  const fileEntry = formData.get("credentialPhoto");
  if (!(fileEntry instanceof File) || fileEntry.size === 0) {
    return {
      status: "error",
      message: "Selecciona una fotografía de tu credencial vigente.",
    };
  }

  let savedRelativePath: string | null = null;

  try {
    savedRelativePath = await savePrivateCredentialFile(fileEntry);
    const repo = new PrismaDiscountRepository();
    await requestDiscount(repo, passenger.id, {
      discountType: formData.get("discountType"),
      credentialPhotoPath: savedRelativePath,
    });

    revalidateDiscountPaths();
    return {
      status: "success",
      message: "Tu solicitud de descuento fue enviada y está en revisión.",
    };
  } catch (error) {
    if (savedRelativePath) {
      await deletePrivateCredentialFile(savedRelativePath);
    }
    if (error instanceof DomainError) {
      return { status: "error", message: error.message };
    }
    return {
      status: "error",
      message: "Ocurrió un problema al enviar tu solicitud. Intenta nuevamente.",
    };
  }
}

export async function replaceDiscountCredentialAction(
  _prevState: DiscountRequestActionState,
  formData: FormData,
): Promise<DiscountRequestActionState> {
  const passenger = await assertRole("PASSENGER");

  const requestId = String(formData.get("requestId") ?? "").trim();
  const fileEntry = formData.get("credentialPhoto");
  if (!(fileEntry instanceof File) || fileEntry.size === 0) {
    return {
      status: "error",
      message: "Selecciona una nueva fotografía de tu credencial vigente.",
    };
  }

  try {
    const replaceCredential = createReplaceDiscountCredential({
      repo: new PrismaDiscountRepository(),
      storage: getFileStorage(),
    });
    await replaceCredential({
      requestId,
      userId: passenger.id,
      file: fileEntry,
    });

    revalidateDiscountPaths();
    return {
      status: "success",
      message: "Actualizamos la fotografía de tu credencial. Tu solicitud sigue en revisión.",
    };
  } catch (error) {
    if (error instanceof DomainError) {
      return { status: "error", message: error.message };
    }
    return {
      status: "error",
      message: "No pudimos actualizar la fotografía de tu credencial. Intenta de nuevo.",
    };
  }
}

export async function withdrawDiscountRequestAction(
  requestId: string,
): Promise<DiscountRequestActionState> {
  const passenger = await assertRole("PASSENGER");

  try {
    const withdraw = createWithdrawDiscountRequest({
      repo: new PrismaDiscountRepository(),
      storage: getFileStorage(),
    });
    await withdraw({ requestId, userId: passenger.id });

    revalidateDiscountPaths();
    return {
      status: "success",
      message: "Retiramos tu solicitud pendiente. Puedes enviar una nueva cuando quieras.",
    };
  } catch (error) {
    if (error instanceof DomainError) {
      return { status: "error", message: error.message };
    }
    return {
      status: "error",
      message: "No pudimos retirar tu solicitud. Intenta de nuevo.",
    };
  }
}
