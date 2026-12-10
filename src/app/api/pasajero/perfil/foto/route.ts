import { NextResponse } from "next/server";

import { prisma } from "@/infrastructure/db/prisma";
import { getFileStorage } from "@/infrastructure/files/file-storage-factory";
import { requireApiRole } from "@/lib/auth/require-role";

/** Sirve la foto de perfil privada del pasajero autenticado. */
export async function GET() {
  const auth = await requireApiRole("PASSENGER");
  if (!auth.ok) return auth.response;

  const user = await prisma.user.findFirst({
    where: { id: auth.user.id, deletedAt: null },
    select: { photoUrl: true },
  });

  if (!user?.photoUrl) {
    return NextResponse.json({ error: "Sin imagen." }, { status: 404 });
  }

  const stored = await getFileStorage().getBuffer(user.photoUrl);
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
