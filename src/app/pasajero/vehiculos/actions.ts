"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { uploadValidatedImage } from "@/application/files/file-storage";
import { InputError } from "@/application/shared/input-error";
import { systemClock } from "@/application/shared/ports";
import { createAddVehicle } from "@/application/vehicles/add-vehicle";
import { createRemoveVehicle } from "@/application/vehicles/remove-vehicle";
import { createUpdateVehicle } from "@/application/vehicles/update-vehicle";
import type { VehicleField } from "@/application/vehicles/vehicle-input";
import { DomainError } from "@/domain/shared/domain-error";
import { uuidSchema } from "@/domain/shared/validators";
import { getFileStorage } from "@/infrastructure/files/file-storage-factory";
import { PrismaVehicleRepository } from "@/infrastructure/vehicles/prisma-vehicle-repository";
import { assertRole } from "@/lib/auth/require-role";

export interface VehicleFormValues {
  vehicleTypeId?: string;
  brand?: string;
  model?: string;
  color?: string;
  plate?: string;
  hasPhoto?: boolean;
}

export interface VehicleFormState {
  error?: string;
  fieldErrors?: Partial<Record<VehicleField, string>>;
  values?: VehicleFormValues;
}

export interface DeleteVehicleState {
  error?: string;
}

function readVehicleFormValues(formData: FormData): VehicleFormValues {
  return {
    vehicleTypeId: String(formData.get("vehicleTypeId") ?? ""),
    brand: String(formData.get("brand") ?? ""),
    model: String(formData.get("model") ?? ""),
    color: String(formData.get("color") ?? ""),
    plate: String(formData.get("plate") ?? ""),
  };
}

function readUploadedPhoto(formData: FormData): File | null {
  const entry = formData.get("photo");
  if (entry instanceof File && entry.size > 0) return entry;
  return null;
}

export async function addVehicleAction(
  _prevState: VehicleFormState,
  formData: FormData,
): Promise<VehicleFormState> {
  const sessionUser = await assertRole("PASSENGER");
  const values = readVehicleFormValues(formData);
  const photoFile = readUploadedPhoto(formData);
  const repo = new PrismaVehicleRepository();
  const addVehicle = createAddVehicle({ vehicles: repo });

  let uploadedPathname: string | null = null;
  try {
    if (photoFile) {
      uploadedPathname = await uploadValidatedImage(getFileStorage(), "vehicles", photoFile);
    }
    await addVehicle(sessionUser.id, {
      ...values,
      photoUrl: uploadedPathname,
    });
  } catch (error) {
    if (uploadedPathname) {
      await getFileStorage().delete(uploadedPathname);
    }
    if (error instanceof InputError) {
      return {
        fieldErrors: error.fieldErrors as Partial<Record<VehicleField, string>>,
        values,
      };
    }
    if (error instanceof DomainError) {
      return { error: error.message, values };
    }
    return { error: "No se pudo registrar el vehículo. Intenta de nuevo.", values };
  }

  revalidatePath("/pasajero/vehiculos");
  redirect("/pasajero/vehiculos");
}

export async function updateVehicleAction(
  vehicleId: string,
  _prevState: VehicleFormState,
  formData: FormData,
): Promise<VehicleFormState> {
  const sessionUser = await assertRole("PASSENGER");
  const parsedId = uuidSchema("El identificador del vehículo no es válido.").safeParse(vehicleId);
  if (!parsedId.success) {
    return {
      error: parsedId.error.issues[0]?.message ?? "El identificador del vehículo no es válido.",
    };
  }

  const values = readVehicleFormValues(formData);
  const photoFile = readUploadedPhoto(formData);
  const removePhoto = formData.get("removePhoto") === "on";
  const repo = new PrismaVehicleRepository();
  const updateVehicle = createUpdateVehicle({ vehicles: repo });

  const existing = await repo.findByIdAndOwner(parsedId.data, sessionUser.id);
  if (!existing) {
    return { error: "Vehículo no encontrado.", values };
  }

  let uploadedPathname: string | null = null;
  const previousPhoto = existing.photoUrl;

  try {
    let nextPhotoUrl: string | null = existing.photoUrl;
    if (photoFile) {
      uploadedPathname = await uploadValidatedImage(getFileStorage(), "vehicles", photoFile);
      nextPhotoUrl = uploadedPathname;
    } else if (removePhoto) {
      nextPhotoUrl = null;
    }

    await updateVehicle(sessionUser.id, parsedId.data, {
      ...values,
      photoUrl: nextPhotoUrl,
    });

    if (previousPhoto && previousPhoto !== nextPhotoUrl) {
      await getFileStorage().delete(previousPhoto);
    }
  } catch (error) {
    if (uploadedPathname) {
      await getFileStorage().delete(uploadedPathname);
    }
    if (error instanceof InputError) {
      return {
        fieldErrors: error.fieldErrors as Partial<Record<VehicleField, string>>,
        values: { ...values, hasPhoto: Boolean(existing.photoUrl) },
      };
    }
    if (error instanceof DomainError) {
      return { error: error.message, values: { ...values, hasPhoto: Boolean(existing.photoUrl) } };
    }
    return {
      error: "No se pudo actualizar el vehículo. Intenta de nuevo.",
      values: { ...values, hasPhoto: Boolean(existing.photoUrl) },
    };
  }

  revalidatePath("/pasajero/vehiculos");
  revalidatePath(`/pasajero/vehiculos/${parsedId.data}`);
  redirect("/pasajero/vehiculos");
}

export async function removeVehicleAction(
  vehicleId: string,
  _prevState: DeleteVehicleState,
  _formData: FormData,
): Promise<DeleteVehicleState> {
  void _formData;
  const sessionUser = await assertRole("PASSENGER");
  const parsedId = uuidSchema("El identificador del vehículo no es válido.").safeParse(vehicleId);
  if (!parsedId.success) {
    return {
      error: parsedId.error.issues[0]?.message ?? "El identificador del vehículo no es válido.",
    };
  }

  const repo = new PrismaVehicleRepository();
  const existing = await repo.findByIdAndOwner(parsedId.data, sessionUser.id);
  const removeVehicle = createRemoveVehicle({ vehicles: repo, clock: systemClock });

  try {
    await removeVehicle(sessionUser.id, parsedId.data);
    if (existing?.photoUrl) {
      await getFileStorage().delete(existing.photoUrl);
    }
  } catch (error) {
    if (error instanceof DomainError) {
      return { error: error.message };
    }
    return { error: "No se pudo eliminar el vehículo. Intenta de nuevo." };
  }

  revalidatePath("/pasajero/vehiculos");
  redirect("/pasajero/vehiculos");
}
