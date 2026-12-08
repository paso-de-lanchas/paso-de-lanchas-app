import { isWebPushConfigured } from "@/infrastructure/notifications/web-push-sender";
import { requireApiRole } from "@/lib/auth/require-role";
import { env } from "@/lib/env";

/** Entrega la llave pública VAPID al navegador del pasajero (sin NEXT_PUBLIC_*). */
export async function GET() {
  const auth = await requireApiRole("PASSENGER");
  if (!auth.ok) return auth.response;

  const publicKey = isWebPushConfigured() ? (env.VAPID_PUBLIC_KEY ?? null) : null;
  return Response.json({ publicKey }, { headers: { "Cache-Control": "no-store" } });
}
