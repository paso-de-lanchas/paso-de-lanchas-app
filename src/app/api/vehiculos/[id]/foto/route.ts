import { NextResponse } from "next/server";

import { uuidSchema } from "@/domain/shared/validators";
import { prisma } from "@/infrastructure/db/prisma";
import { getFileStorage } from "@/infrastructure/files/file-storage-factory";
import { requireApiRole } from "@/lib/auth/require-role";

/**
 * Sirve la foto privada de un vehículo desde almacenamiento privado.
 * Permisos: el pasajero dueño del vehículo, o ADMIN / SUPERADMIN (p. ej. al revisar en taquilla).
 */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole("PASSENGER", "ADMIN", "SUPERADMIN");
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const parsedId = uuidSchema().safeParse(id);
  if (!parsedId.success) {
    return NextResponse.json({ error: "Identificador de vehículo no válido." }, { status: 400 });
  }

  const vehicle = await prisma.vehicle.findFirst({
    where: { id: parsedId.data, deletedAt: null },
    select: { ownerId: true, photoUrl: true },
  });

  if (!vehicle) {
    return NextResponse.json({ error: "Vehículo no encontrado." }, { status: 404 });
  }

  if (auth.user.role === "PASSENGER" && vehicle.ownerId !== auth.user.id) {
    return NextResponse.json(
      { error: "No tienes permiso para ver la fotografía de este vehículo." },
      { status: 403 },
    );
  }

  if (!vehicle.photoUrl) {
    return NextResponse.json({ error: "Sin imagen." }, { status: 404 });
  }

  const stored = await getFileStorage().getBuffer(vehicle.photoUrl);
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
