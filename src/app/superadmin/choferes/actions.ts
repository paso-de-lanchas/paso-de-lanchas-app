"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createAssignDriverToVessel } from "@/application/drivers/assign-driver-to-vessel";
import {
  createRemoveDriverPhoto,
  createUploadDriverPhoto,
} from "@/application/drivers/driver-photo";
import { createUnassignDriver } from "@/application/drivers/unassign-driver";
import { createUpdateDriver } from "@/application/drivers/update-driver";
import { InputError } from "@/application/shared/input-error";
import { DomainError } from "@/domain/shared/domain-error";
import { auditLogData } from "@/infrastructure/audit/prisma-audit-logger";
import { prisma } from "@/infrastructure/db/prisma";
import { PrismaDriverPhotoRepository } from "@/infrastructure/drivers/prisma-driver-photo-repository";
import { PrismaDriverRepository } from "@/infrastructure/drivers/prisma-driver.repository";
import { getFileStorage } from "@/infrastructure/files/file-storage-factory";
import { assertRole } from "@/lib/auth/require-role";

export interface DriverActionState {
  error: string | null;
  success: string | null;
}

const unassignInputSchema = z.object({
  driverId: z.string().trim().min(1, "Identificador de chofer inválido."),
  assignmentId: z.string().trim().min(1, "Identificador de asignación inválido."),
});

export async function updateDriverAction(
  driverId: string,
  _prevState: DriverActionState,
  formData: FormData,
): Promise<DriverActionState> {
  const actor = await assertRole("SUPERADMIN");

  try {
    await prisma.$transaction(async (tx) => {
      const repo = new PrismaDriverRepository(tx);
      const updateDriver = createUpdateDriver(repo);

      const driverUpdated = await updateDriver({
        driverId,
        fullName: String(formData.get("fullName") ?? ""),
        phone: String(formData.get("phone") ?? ""),
      });

      await tx.auditLog.create({
        data: auditLogData({
          userId: actor.id,
          action: "DRIVER_UPDATED",
          entity: "user",
          entityId: driverId,
          details: { fullName: driverUpdated.fullName, phone: driverUpdated.phone },
        }),
      });
    });
  } catch (err) {
    if (err instanceof InputError || err instanceof DomainError) {
      return { error: err.message, success: null };
    }
    return { error: "No se pudieron guardar los datos del chofer.", success: null };
  }

  revalidatePath("/superadmin/choferes");
  revalidatePath(`/superadmin/choferes/${driverId}`);
  return { error: null, success: "Datos del chofer actualizados correctamente." };
}

export async function updateDriverPhotoAction(
  driverId: string,
  _prevState: DriverActionState,
  formData: FormData,
): Promise<DriverActionState> {
  const actor = await assertRole("SUPERADMIN");
  const intent = String(formData.get("intent") ?? "upload");

  try {
    const repo = new PrismaDriverPhotoRepository();
    const storage = getFileStorage();

    if (intent === "remove") {
      await createRemoveDriverPhoto({ repo, storage })({
        driverId,
        actorUserId: actor.id,
      });
      revalidatePath("/superadmin/choferes");
      revalidatePath(`/superadmin/choferes/${driverId}`);
      return { error: null, success: "Fotografía del chofer eliminada." };
    }

    const fileEntry = formData.get("photo");
    if (!(fileEntry instanceof File) || fileEntry.size === 0) {
      return { error: "Selecciona una imagen JPEG, PNG o WebP.", success: null };
    }

    await createUploadDriverPhoto({ repo, storage })({
      driverId,
      file: fileEntry,
      actorUserId: actor.id,
    });

    revalidatePath("/superadmin/choferes");
    revalidatePath(`/superadmin/choferes/${driverId}`);
    return { error: null, success: "Fotografía del chofer actualizada correctamente." };
  } catch (err) {
    if (err instanceof DomainError) {
      return { error: err.message, success: null };
    }
    return { error: "No se pudo actualizar la fotografía del chofer.", success: null };
  }
}

export async function assignDriverAction(
  driverId: string,
  _prevState: DriverActionState,
  formData: FormData,
): Promise<DriverActionState> {
  const actor = await assertRole("SUPERADMIN");
  const vesselId = String(formData.get("vesselId") ?? "").trim();

  if (!vesselId) {
    return { error: "Selecciona una embarcación para asignar.", success: null };
  }

  try {
    await prisma.$transaction(async (tx) => {
      const repo = new PrismaDriverRepository(tx);
      const assignDriver = createAssignDriverToVessel(repo);

      const assignment = await assignDriver({ driverId, vesselId });

      await tx.auditLog.create({
        data: auditLogData({
          userId: actor.id,
          action: "DRIVER_ASSIGNED_TO_VESSEL",
          entity: "vessel_driver",
          entityId: assignment.id,
          details: { driverId, vesselId },
        }),
      });
    });
  } catch (err) {
    if (err instanceof DomainError) {
      return { error: err.message, success: null };
    }
    return { error: "No se pudo asignar el chofer a la embarcación.", success: null };
  }

  revalidatePath("/superadmin/choferes");
  revalidatePath(`/superadmin/choferes/${driverId}`);
  revalidatePath(`/superadmin/flota/${vesselId}`);
  revalidatePath("/admin/operacion");
  return { error: null, success: "Chofer asignado a la embarcación." };
}

export async function unassignDriverAction(
  driverId: string,
  assignmentId: string,
): Promise<DriverActionState> {
  const actor = await assertRole("SUPERADMIN");

  const parsed = unassignInputSchema.safeParse({ driverId, assignmentId });
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Datos de asignación inválidos.",
      success: null,
    };
  }

  try {
    const record = await prisma.$transaction(async (tx) => {
      const existing = await tx.vesselDriver.findUnique({
        where: { id: parsed.data.assignmentId },
      });

      if (!existing || existing.unassignedAt !== null) {
        throw new DomainError(
          "ASSIGNMENT_ALREADY_UNASSIGNED",
          "Esta asignación ya se había retirado.",
        );
      }

      const activeTrip = await tx.departure.findFirst({
        where: {
          vesselId: existing.vesselId,
          status: "IN_TRANSIT",
        },
        select: { id: true },
      });

      if (activeTrip) {
        throw new DomainError(
          "VESSEL_IN_TRANSIT",
          "No se puede retirar al chofer mientras la embarcación está en tránsito.",
        );
      }

      const repo = new PrismaDriverRepository(tx);
      const unassign = createUnassignDriver(repo);

      const unassigned = await unassign({
        driverId: parsed.data.driverId,
        assignmentId: parsed.data.assignmentId,
      });

      await tx.auditLog.create({
        data: auditLogData({
          userId: actor.id,
          action: "DRIVER_UNASSIGNED_FROM_VESSEL",
          entity: "vessel_driver",
          entityId: unassigned.id,
          details: {
            driverId: parsed.data.driverId,
            vesselId: unassigned.vesselId,
            unassignedAt: unassigned.unassignedAt,
          },
        }),
      });

      return unassigned;
    });

    revalidatePath("/superadmin/choferes");
    revalidatePath(`/superadmin/choferes/${parsed.data.driverId}`);
    revalidatePath(`/superadmin/flota/${record.vesselId}`);
    revalidatePath("/admin/operacion");
    return { error: null, success: "Asignación retirada correctamente." };
  } catch (err) {
    if (err instanceof DomainError) {
      revalidatePath("/superadmin/choferes");
      revalidatePath(`/superadmin/choferes/${parsed.data.driverId}`);
      const message =
        err.code === "ASSIGNMENT_ALREADY_UNASSIGNED"
          ? "Esta asignación ya se había retirado."
          : err.message;
      return { error: message, success: null };
    }
    return { error: "No se pudo retirar la asignación del chofer.", success: null };
  }
}
