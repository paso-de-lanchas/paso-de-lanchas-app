"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { uploadValidatedImage } from "@/application/files/file-storage";
import { createChangeVesselStatus } from "@/application/fleet/change-vessel-status";
import { createCreateVessel } from "@/application/fleet/create-vessel";
import { createUpdateVessel } from "@/application/fleet/update-vessel";
import { isSafeStoragePathname } from "@/domain/files/image-validation";
import { isVehicleSpace, type VehicleSpace } from "@/domain/fleet/vehicle-space";
import { VESSEL_KINDS, type VesselKind } from "@/domain/fleet/vessel";
import { VESSEL_STATUSES, type VesselStatus } from "@/domain/fleet/vessel-status";
import { DomainError } from "@/domain/shared/domain-error";
import { prismaAuditLogger } from "@/infrastructure/audit/prisma-audit-logger";
import { prisma } from "@/infrastructure/db/prisma";
import { getFileStorage } from "@/infrastructure/files/file-storage-factory";
import { PrismaVesselRepository } from "@/infrastructure/fleet/prisma-vessel-repository";
import { PrismaVesselStatusRepository } from "@/infrastructure/fleet/prisma-vessel-status.repository";
import { assertRole } from "@/lib/auth/require-role";

export interface VesselActionState {
  error: string | null;
}

export interface VesselStatusActionState {
  error: string | null;
  success: string | null;
}

function readUploadedPhoto(formData: FormData): File | null {
  const entry = formData.get("photo");
  if (entry instanceof File && entry.size > 0) return entry;
  return null;
}

function parseVehicleCapacities(
  formData: FormData,
  kind: VesselKind,
): Array<{ space: VehicleSpace; capacity: number }> {
  if (kind !== "FERRY") {
    return [];
  }

  const capacities: Array<{ space: VehicleSpace; capacity: number }> = [];

  for (const [key, rawValue] of formData.entries()) {
    if (!key.startsWith("vehicleCapacity_")) continue;

    const space = key.replace("vehicleCapacity_", "");
    if (!isVehicleSpace(space)) continue;

    const rawText = String(rawValue).trim();
    const capacity = rawText === "" ? 0 : Number(rawText);

    capacities.push({
      space,
      capacity,
    });
  }

  return capacities;
}

function parseFormPayload(formData: FormData, photoUrl: string | null) {
  const rawKind = String(formData.get("kind") ?? "BOAT");
  const kind: VesselKind = VESSEL_KINDS.includes(rawKind as VesselKind)
    ? (rawKind as VesselKind)
    : "BOAT";

  const rawPassengerCapacity = String(formData.get("passengerCapacity") ?? "").trim();

  return {
    code: String(formData.get("code") ?? ""),
    name: String(formData.get("name") ?? ""),
    kind,
    registration: String(formData.get("registration") ?? ""),
    color: String(formData.get("color") ?? ""),
    photoUrl,
    passengerCapacity: rawPassengerCapacity === "" ? NaN : Number(rawPassengerCapacity),
    vehicleCapacities: parseVehicleCapacities(formData, kind),
  };
}

export async function createVesselAction(
  _prevState: VesselActionState,
  formData: FormData,
): Promise<VesselActionState> {
  const user = await assertRole("SUPERADMIN");
  const photoFile = readUploadedPhoto(formData);
  let uploadedPathname: string | null = null;

  try {
    if (photoFile) {
      uploadedPathname = await uploadValidatedImage(getFileStorage(), "vessels", photoFile);
    }

    const repo = new PrismaVesselRepository(prisma);
    const auditLogger = prismaAuditLogger(prisma);
    const createVessel = createCreateVessel(repo, auditLogger);
    const payload = parseFormPayload(formData, uploadedPathname);

    const created = await createVessel(payload, user.id);

    if (uploadedPathname) {
      await auditLogger.log({
        userId: user.id,
        action: "VESSEL_PHOTO_UPDATED",
        entity: "vessels",
        entityId: created.id,
        details: { code: created.code, name: created.name, hadPreviousPhoto: false },
      });
    }
  } catch (error) {
    if (uploadedPathname) {
      await getFileStorage().delete(uploadedPathname);
    }
    if (error instanceof DomainError) {
      return { error: error.message };
    }
    return {
      error: "Ocurrió un error inesperado al registrar la embarcación.",
    };
  }

  revalidatePath("/superadmin/flota");
  redirect("/superadmin/flota");
}

export async function updateVesselAction(
  vesselId: string,
  _prevState: VesselActionState,
  formData: FormData,
): Promise<VesselActionState> {
  const user = await assertRole("SUPERADMIN");
  const photoFile = readUploadedPhoto(formData);
  const removePhoto = formData.get("removePhoto") === "on";
  const repo = new PrismaVesselRepository(prisma);
  const existing = await repo.findById(vesselId);
  const previousPhoto = existing?.photoUrl ?? null;

  let uploadedPathname: string | null = null;

  try {
    let nextPhotoUrl: string | null =
      previousPhoto && isSafeStoragePathname(previousPhoto) ? previousPhoto : null;

    if (photoFile) {
      uploadedPathname = await uploadValidatedImage(getFileStorage(), "vessels", photoFile);
      nextPhotoUrl = uploadedPathname;
    } else if (removePhoto) {
      nextPhotoUrl = null;
    } else if (previousPhoto) {
      // Conserva URL externa antigua si no se subió ni se pidió quitar foto.
      nextPhotoUrl = previousPhoto;
    }

    const auditLogger = prismaAuditLogger(prisma);
    const updateVessel = createUpdateVessel(repo, auditLogger);
    // Si previousPhoto es URL externa antigua y no cambió, la preservamos sin fallar el validador de storage.
    const preservedLegacyUrl =
      !photoFile && !removePhoto && previousPhoto && !isSafeStoragePathname(previousPhoto);

    const payload = parseFormPayload(formData, preservedLegacyUrl ? null : nextPhotoUrl);
    const updated = await updateVessel(vesselId, payload, user.id);

    if (preservedLegacyUrl && previousPhoto) {
      await prisma.vessel.update({
        where: { id: updated.id },
        data: { photoUrl: previousPhoto },
      });
    }

    if (photoFile) {
      await auditLogger.log({
        userId: user.id,
        action: "VESSEL_PHOTO_UPDATED",
        entity: "vessels",
        entityId: updated.id,
        details: {
          code: updated.code,
          name: updated.name,
          hadPreviousPhoto: Boolean(previousPhoto),
        },
      });
    } else if (removePhoto && previousPhoto) {
      await auditLogger.log({
        userId: user.id,
        action: "VESSEL_PHOTO_REMOVED",
        entity: "vessels",
        entityId: updated.id,
        details: { code: updated.code, name: updated.name },
      });
    }

    if (previousPhoto && previousPhoto !== nextPhotoUrl && isSafeStoragePathname(previousPhoto)) {
      await getFileStorage().delete(previousPhoto);
    }
  } catch (error) {
    if (uploadedPathname) {
      await getFileStorage().delete(uploadedPathname);
    }
    if (error instanceof DomainError) {
      return { error: error.message };
    }
    return {
      error: "Ocurrió un error inesperado al actualizar la embarcación.",
    };
  }

  revalidatePath("/superadmin/flota");
  revalidatePath("/superadmin/flota/" + vesselId);
  redirect("/superadmin/flota");
}

export async function changeVesselStatusAction(
  vesselId: string,
  _prevState: VesselStatusActionState,
  formData: FormData,
): Promise<VesselStatusActionState> {
  const user = await assertRole("SUPERADMIN");

  const rawToStatus = String(formData.get("toStatus") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim();

  if (!VESSEL_STATUSES.includes(rawToStatus as VesselStatus)) {
    return {
      error: "Selecciona un estado válido para la embarcación.",
      success: null,
    };
  }

  try {
    const statusRepo = new PrismaVesselStatusRepository(prisma);
    const changeVesselStatus = createChangeVesselStatus(statusRepo);
    await changeVesselStatus({
      vesselId,
      toStatus: rawToStatus as VesselStatus,
      reason,
      changedById: user.id,
    });
  } catch (error) {
    if (error instanceof DomainError) {
      return { error: error.message, success: null };
    }
    return {
      error: "Ocurrió un error inesperado al cambiar el estado de la embarcación.",
      success: null,
    };
  }

  revalidatePath("/superadmin/flota");
  revalidatePath("/superadmin/flota/" + vesselId);

  return {
    error: null,
    success: "Estado de la embarcación actualizado y registrado en el historial.",
  };
}
