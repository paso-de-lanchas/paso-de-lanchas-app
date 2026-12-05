import { NextResponse } from "next/server";

import { uuidSchema } from "@/domain/shared/validators";
import {
  PrismaDiscountRepository,
  readPrivateCredentialFile,
} from "@/infrastructure/account/prisma-discount-repository";
import { requireApiRole } from "@/lib/auth/require-role";

/**
 * Sirve la credencial de descuento desde almacenamiento privado (Vercel Blob o uploads/ local).
 * Solo la pueden ver: el propio pasajero dueño de la solicitud, ADMIN y SUPERADMIN.
 */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole("ADMIN", "SUPERADMIN", "PASSENGER");
  if (!auth.ok) {
    return auth.response;
  }

  const { id } = await context.params;
  const parsedId = uuidSchema().safeParse(id);
  if (!parsedId.success) {
    return NextResponse.json({ error: "Identificador de solicitud no válido." }, { status: 400 });
  }

  const repo = new PrismaDiscountRepository();
  const discountRequest = await repo.findById(parsedId.data);

  if (!discountRequest) {
    return NextResponse.json(
      { error: "No se encontró la solicitud de descuento." },
      { status: 404 },
    );
  }

  if (auth.user.role === "PASSENGER" && discountRequest.userId !== auth.user.id) {
    return NextResponse.json(
      { error: "No tienes permiso para ver esta credencial." },
      { status: 403 },
    );
  }

  const stored = await readPrivateCredentialFile(discountRequest.credentialPhotoPath);
  if (!stored) {
    return NextResponse.json(
      { error: "Sin imagen disponible para esta credencial." },
      { status: 404 },
    );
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
