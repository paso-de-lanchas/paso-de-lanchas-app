import type { Clock } from "@/application/shared/ports";

import type { PaymentGateway, PaymentRepository, ProcessProviderPaymentResult } from "./ports";

export interface ConfirmOnlinePaymentDeps {
  payments: PaymentRepository;
  gateway: PaymentGateway;
  clock: Clock;
}

export function createConfirmOnlinePayment(deps: ConfirmOnlinePaymentDeps) {
  return async function confirmOnlinePayment(
    headers: Parameters<PaymentGateway["verifyWebhook"]>[0],
  ): Promise<ProcessProviderPaymentResult> {
    const providerPayment = await deps.gateway.verifyWebhook(headers);
    if (!providerPayment) {
      await deps.payments.recordRejectedWebhook({
        userId: null,
        action: "WEBHOOK_REJECTED",
        details: { reason: "INVALID_SIGNATURE_OR_PAYMENT_DATA" },
      });
      return { status: "REJECTED", notifications: [] };
    }

    return deps.payments.processProviderPayment(providerPayment, deps.clock.now());
  };
}
