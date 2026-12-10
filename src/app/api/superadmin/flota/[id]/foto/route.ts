import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { createRemoveVesselPhoto, createUploadVesselPhoto } from "@/application/fleet/vessel-photo";
import { isSafeStoragePathname } from "@/domain/files/image-validation";
import { DomainError } from "@/domain/shared/domain-error";
import { uuidSchema } from "@/domain/shared/validators";
import { prisma } from "@/infrastructure/db/prisma";
import { getFileStorage } from "@/infrastructure/files/file-storage-factory";
import { PrismaVesselPhotoRepository } from "@/infrastructure/fleet/prisma-vessel-photo-repository";
import { requireApiRole } from "@/lib/auth/require-role";

/**
 * Sirve la fotografía privada de una embarcación.
 * Permisos: ADMIN, SUPERADMIN o DRIVER asignado activamente a la embarcación.
 */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole("ADMIN", "SUPERADMIN", "DRIVER");
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const parsedId = uuidSchema().safeParse(id);
  if (!parsedId.success) {
    return NextResponse.json({ error: "Identificador de embarcación no válido." }, { status: 400 });
  }

  if (auth.user.role === "DRIVER") {
    const assignment = await prisma.vesselDriver.findFirst({
      where: {
        driverId: auth.user.id,
        vesselId: parsedId.data,
        unassignedAt: null,
      },
      select: { id: true },
    });
    if (!assignment) {
      return NextResponse.json(
        { error: "No tienes permiso para ver la fotografía de esta embarcación." },
        { status: 403 },
      );
    }
  }

  const vessel = await prisma.vessel.findUnique({
    where: { id: parsedId.data },
    select: { photoUrl: true },
  });

  if (!vessel?.photoUrl || !isSafeStoragePathname(vessel.photoUrl)) {
    return NextResponse.json({ error: "Sin imagen." }, { status: 404 });
  }

  const stored = await getFileStorage().getBuffer(vessel.photoUrl);
  if (!stored) {
    return NextResponse.json({ error: "Sin imagen." }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(stored.buffer), {
    status: 200,
    headers: {
      "Content-Type": stored.contentType,
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}

/** Sube o reemplaza la fotografía privada de una embarcación (solo SUPERADMIN). */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole("SUPERADMIN");
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Envía el archivo en formato multipart/form-data." },
      { status: 400 },
    );
  }

  const fileEntry = formData.get("photo");
  if (!(fileEntry instanceof File) || fileEntry.size === 0) {
    return NextResponse.json({ error: "Selecciona una imagen JPEG, PNG o WebP." }, { status: 400 });
  }

  try {
    const upload = createUploadVesselPhoto({
      repo: new PrismaVesselPhotoRepository(),
      storage: getFileStorage(),
    });
    await upload({ vesselId: id, file: fileEntry, actorUserId: auth.user.id });

    revalidatePath("/superadmin/flota");
    revalidatePath(`/superadmin/flota/${id}`);
    return NextResponse.json({ ok: true, photoUrl: `/api/superadmin/flota/${id}/foto` });
  } catch (error) {
    if (error instanceof DomainError) {
      const status = error.code === "VESSEL_NOT_FOUND" ? 404 : 400;
      return NextResponse.json({ error: error.message }, { status });
    }
    return NextResponse.json(
      { error: "No se pudo guardar la fotografía de la embarcación." },
      { status: 500 },
    );
  }
}

/** Elimina la fotografía privada de una embarcación (solo SUPERADMIN). */
export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole("SUPERADMIN");
  if (!auth.ok) return auth.response;

  const { id } = await context.params;

  try {
    const remove = createRemoveVesselPhoto({
      repo: new PrismaVesselPhotoRepository(),
      storage: getFileStorage(),
    });
    await remove({ vesselId: id, actorUserId: auth.user.id });

    revalidatePath("/superadmin/flota");
    revalidatePath(`/superadmin/flota/${id}`);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof DomainError) {
      const status = error.code === "VESSEL_NOT_FOUND" ? 404 : 400;
      return NextResponse.json({ error: error.message }, { status });
    }
    return NextResponse.json(
      { error: "No se pudo eliminar la fotografía de la embarcación." },
      { status: 500 },
    );
  }
}
