"use server";

import { redirect } from "next/navigation";

import { createStartOnlineTopUp } from "@/application/payments/start-online-top-up";
import { DomainError } from "@/domain/shared/domain-error";
import { createMercadoPagoGateway } from "@/infrastructure/payments/mercado-pago-gateway";
import { PrismaPaymentRepository } from "@/infrastructure/payments/prisma-payment-repository";
import { assertRole } from "@/lib/auth/require-role";
import { env } from "@/lib/env";

export interface OnlineTopUpActionState {
  status: "idle" | "error";
  message?: string;
}

const UNAVAILABLE_MESSAGE =
  "Las recargas en línea no están disponibles por ahora; recarga en taquilla.";

export async function startOnlineTopUpAction(
  _previousState: OnlineTopUpActionState,
  formData: FormData,
): Promise<OnlineTopUpActionState> {
  const passenger = await assertRole("PASSENGER");

  let redirectUrl: string;
  try {
    const result = await createStartOnlineTopUp({
      payments: new PrismaPaymentRepository(),
      gateway: createMercadoPagoGateway({
        mode: env.MP_MODE,
        accessToken: env.MP_ACCESS_TOKEN,
        webhookSecret: env.MP_WEBHOOK_SECRET,
        appUrl: env.APP_URL,
      }),
      clock: { now: () => new Date() },
    })({ amount: formData.get("amount") }, passenger.id, passenger.email);
    redirectUrl = result.redirectUrl;
  } catch (error) {
    if (error instanceof DomainError) {
      if (
        error.code === "PAYMENT_CONFIGURATION_MISSING" ||
        error.code === "TEST_CREDENTIALS_REQUIRED" ||
        error.code === "PRODUCTION_CREDENTIALS_REQUIRED"
      ) {
        return { status: "error", message: UNAVAILABLE_MESSAGE };
      }
      return { status: "error", message: error.message };
    }
    return {
      status: "error",
      message: "No pudimos conectar con Mercado Pago. Intenta de nuevo o recarga en taquilla.",
    };
  }

  redirect(redirectUrl);
}
