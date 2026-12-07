import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import {
  createRemoveDriverPhoto,
  createUploadDriverPhoto,
} from "@/application/drivers/driver-photo";
import { isSafeStoragePathname } from "@/domain/files/image-validation";
import { DomainError } from "@/domain/shared/domain-error";
import { uuidSchema } from "@/domain/shared/validators";
import { prisma } from "@/infrastructure/db/prisma";
import { PrismaDriverPhotoRepository } from "@/infrastructure/drivers/prisma-driver-photo-repository";
import { getFileStorage } from "@/infrastructure/files/file-storage-factory";
import { requireApiRole } from "@/lib/auth/require-role";

/**
 * Sirve la fotografía privada de un chofer.
 * Permisos: ADMIN, SUPERADMIN o el propio chofer.
 */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole("ADMIN", "SUPERADMIN", "DRIVER");
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const parsedId = uuidSchema().safeParse(id);
  if (!parsedId.success) {
    return NextResponse.json({ error: "Identificador de chofer no válido." }, { status: 400 });
  }

  if (auth.user.role === "DRIVER" && auth.user.id !== parsedId.data) {
    return NextResponse.json(
      { error: "No tienes permiso para ver la fotografía de otro chofer." },
      { status: 403 },
    );
  }

  const driver = await prisma.user.findFirst({
    where: { id: parsedId.data, role: "DRIVER", deletedAt: null },
    select: { photoUrl: true },
  });

  if (!driver?.photoUrl || !isSafeStoragePathname(driver.photoUrl)) {
    return NextResponse.json({ error: "Sin imagen." }, { status: 404 });
  }

  const stored = await getFileStorage().getBuffer(driver.photoUrl);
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

/** Sube o reemplaza la fotografía privada de un chofer (solo SUPERADMIN). */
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
    const upload = createUploadDriverPhoto({
      repo: new PrismaDriverPhotoRepository(),
      storage: getFileStorage(),
    });
    await upload({ driverId: id, file: fileEntry, actorUserId: auth.user.id });

    revalidatePath("/superadmin/choferes");
    revalidatePath(`/superadmin/choferes/${id}`);
    return NextResponse.json({ ok: true, photoUrl: `/api/superadmin/choferes/${id}/foto` });
  } catch (error) {
    if (error instanceof DomainError) {
      const status = error.code === "DRIVER_NOT_FOUND" ? 404 : 400;
      return NextResponse.json({ error: error.message }, { status });
    }
    return NextResponse.json(
      { error: "No se pudo guardar la fotografía del chofer." },
      { status: 500 },
    );
  }
}

/** Elimina la fotografía privada de un chofer (solo SUPERADMIN). */
export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole("SUPERADMIN");
  if (!auth.ok) return auth.response;

  const { id } = await context.params;

  try {
    const remove = createRemoveDriverPhoto({
      repo: new PrismaDriverPhotoRepository(),
      storage: getFileStorage(),
    });
    await remove({ driverId: id, actorUserId: auth.user.id });

    revalidatePath("/superadmin/choferes");
    revalidatePath(`/superadmin/choferes/${id}`);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof DomainError) {
      const status = error.code === "DRIVER_NOT_FOUND" ? 404 : 400;
      return NextResponse.json({ error: error.message }, { status });
    }
    return NextResponse.json(
      { error: "No se pudo eliminar la fotografía del chofer." },
      { status: 500 },
    );
  }
}
