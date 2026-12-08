import {
  deletePushSubscriptionInputSchema,
  pushSubscriptionInputSchema,
} from "@/domain/notifications/push-subscription";
import { prisma } from "@/infrastructure/db/prisma";
import { requireApiRole } from "@/lib/auth/require-role";

const MAX_SUBSCRIPTIONS_PER_USER = 5;

/** Registra o reasigna una suscripción Web Push del pasajero autenticado (máximo 5). */
export async function POST(request: Request) {
  const auth = await requireApiRole("PASSENGER");
  if (!auth.ok) return auth.response;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return Response.json({ error: "El cuerpo de la petición no es JSON válido." }, { status: 400 });
  }

  const parsed = pushSubscriptionInputSchema.safeParse(rawBody);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Suscripción push no válida." },
      { status: 400 },
    );
  }

  const { endpoint, keys } = parsed.data;
  const now = new Date();

  await prisma.$transaction(async (tx) => {
    await tx.pushSubscription.upsert({
      where: { endpoint },
      create: {
        userId: auth.user.id,
        endpoint,
        keys,
        createdAt: now,
      },
      update: {
        userId: auth.user.id,
        keys,
        createdAt: now,
      },
    });

    const userSubs = await tx.pushSubscription.findMany({
      where: { userId: auth.user.id },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { id: true },
    });

    if (userSubs.length > MAX_SUBSCRIPTIONS_PER_USER) {
      const toDelete = userSubs.slice(MAX_SUBSCRIPTIONS_PER_USER).map((s) => s.id);
      await tx.pushSubscription.deleteMany({
        where: { id: { in: toDelete } },
      });
    }
  });

  return Response.json({ ok: true }, { status: 201, headers: { "Cache-Control": "no-store" } });
}

/** Elimina la suscripción Web Push indicada solo si pertenece al pasajero autenticado. */
export async function DELETE(request: Request) {
  const auth = await requireApiRole("PASSENGER");
  if (!auth.ok) return auth.response;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return Response.json({ error: "El cuerpo de la petición no es JSON válido." }, { status: 400 });
  }

  const parsed = deletePushSubscriptionInputSchema.safeParse(rawBody);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Endpoint de suscripción no válido." },
      { status: 400 },
    );
  }

  await prisma.pushSubscription.deleteMany({
    where: {
      userId: auth.user.id,
      endpoint: parsed.data.endpoint,
    },
  });

  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
